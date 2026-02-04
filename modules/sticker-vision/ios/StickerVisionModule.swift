import ExpoModulesCore
import Foundation
import Vision
import CoreImage
import ImageIO
import UniformTypeIdentifiers

private let visionQueue = DispatchQueue(label: "stickertap.vision", qos: .userInitiated)

private struct StickerVisionError: CodedError {
  let code: String
  let description: String

  init(_ code: String, _ description: String) {
    self.code = code
    self.description = description
  }
}

private struct BBoxPx: Record {
  @Field var x: Int = 0
  @Field var y: Int = 0
  @Field var width: Int = 0
  @Field var height: Int = 0
}

private struct SubjectMaskResult: Record {
  @Field var maskUri: String = ""
  @Field var imageWidth: Int = 0
  @Field var imageHeight: Int = 0
  @Field var subjectBBoxPx: BBoxPx = .init()
}

private struct RenderStickerParams: Record {
  @Field var imageUri: String = ""
  @Field var maskUri: String = ""
  @Field var subjectBBoxPx: BBoxPx = .init()
  @Field var borderPx: Int = 0
  @Field var paddingPx: Int = 0
  @Field var maxOutputDimension: Int = 1024
}

private struct RenderStickerResult: Record {
  @Field var stickerUri: String = ""
  @Field var width: Int = 0
  @Field var height: Int = 0
}

public final class StickerVisionModule: Module {
  private let ciContext = CIContext(options: [
    .cacheIntermediates: false
  ])

  public func definition() -> ModuleDefinition {
    Name("StickerVision")

    AsyncFunction("generateSubjectMaskAsync") { (imageUri: String) throws -> SubjectMaskResult in
      return try self.generateSubjectMask(imageUri: imageUri)
    }
    .runOnQueue(visionQueue)

    AsyncFunction("renderStickerAsync") { (params: RenderStickerParams) throws -> RenderStickerResult in
      return try self.renderSticker(params: params)
    }
    .runOnQueue(visionQueue)
  }

  private func generateSubjectMask(imageUri: String) throws -> SubjectMaskResult {
    guard #available(iOS 17.0, *) else {
      throw StickerVisionError("ERR_STICKER_VISION_UNAVAILABLE", "StickerVision 需要 iOS 17+")
    }

    let imageURL = try parseFileURL(imageUri)
    let orientation = readOrientation(from: imageURL)

    let handler = VNImageRequestHandler(url: imageURL, orientation: orientation, options: [:])
    let request = VNGenerateForegroundInstanceMaskRequest()

    try handler.perform([request])

    guard let observation = request.results?.first else {
      throw StickerVisionError("ERR_STICKER_VISION_NO_SUBJECT", "未检测到主体，请重拍")
    }

    let instances = observation.allInstances
    if instances.isEmpty {
      throw StickerVisionError("ERR_STICKER_VISION_NO_SUBJECT", "未检测到主体，请重拍")
    }

    let scaledMask = try observation.generateScaledMaskForImage(forInstances: instances, from: handler)
    let bbox = try computeBBox(fromScaledMask: scaledMask)
    let maskFileURL = try writeAlphaMaskPNG(fromScaledMask: scaledMask)

    var result = SubjectMaskResult()
    result.maskUri = maskFileURL.absoluteString
    result.imageWidth = CVPixelBufferGetWidth(scaledMask)
    result.imageHeight = CVPixelBufferGetHeight(scaledMask)
    result.subjectBBoxPx = bbox
    return result
  }

  private func renderSticker(params: RenderStickerParams) throws -> RenderStickerResult {
    guard #available(iOS 17.0, *) else {
      throw StickerVisionError("ERR_STICKER_VISION_UNAVAILABLE", "StickerVision 需要 iOS 17+")
    }

    let borderPx = max(0, params.borderPx)
    let paddingPx = max(0, params.paddingPx)
    let smoothingPad = borderPx > 0 ? max(1, min(10, Int(round(Double(borderPx) * 0.16)))) : 0

    let imageURL = try parseFileURL(params.imageUri)
    let maskURL = try parseFileURL(params.maskUri)

    guard let original = CIImage(contentsOf: imageURL, options: [.applyOrientationProperty: true]) else {
      throw StickerVisionError("ERR_STICKER_VISION_IO", "无法读取原图")
    }

    guard let maskImage = CIImage(contentsOf: maskURL) else {
      throw StickerVisionError("ERR_STICKER_VISION_IO", "无法读取 mask")
    }

    let fullExtent = original.extent
    let cropRect = paddedCropRect(
      bboxTopLeft: params.subjectBBoxPx,
      imageExtent: fullExtent,
      paddingPx: paddingPx + borderPx + smoothingPad + 8
    ).integral

    let originalCropped = original.cropped(to: cropRect)
    let maskCropped = maskImage.cropped(to: cropRect)

    let extent = originalCropped.extent
    let transparent = CIImage(color: CIColor(red: 0, green: 0, blue: 0, alpha: 0)).cropped(to: extent)

    // Convert alpha mask to gray (RGB=alpha, A=1) for morphology / blur.
    let alphaGray = makeAlphaGray(fromAlphaMask: maskCropped).cropped(to: extent)

    let smoothingRadius = borderPx > 0 ? max(2.6, min(12.0, Double(borderPx) * 0.28)) : 1.8
    let postBlur = borderPx > 0 ? max(1.8, min(5.0, Double(borderPx) * 0.12)) : 0.0
    let insetPx: Int = borderPx > 0 ? max(3, min(28, Int(round(Double(borderPx) * 0.36)))) : 0
    let subjectSmoothPx: Int = insetPx > 0 ? max(1, min(8, Int(round(Double(insetPx) * 0.38)))) : 0

    // Border alpha: smooth the mask, then dilate.
    let borderBase = alphaGray
      .clampedToExtent()
      .applyingFilter("CIGaussianBlur", parameters: ["inputRadius": smoothingRadius])
      .cropped(to: extent)

    var borderGray = borderBase.applyingFilter("CIMorphologyMaximum", parameters: [
      "inputRadius": borderPx + smoothingPad
    ])
    .cropped(to: extent)

    if smoothingPad > 0 {
      borderGray = borderGray.applyingFilter("CIMorphologyMinimum", parameters: [
        "inputRadius": smoothingPad
      ])
      .cropped(to: extent)
    }

    // Post-blur yields softer, more rounded curves.
    if postBlur > 0 {
      borderGray = borderGray
        .clampedToExtent()
        .applyingFilter("CIGaussianBlur", parameters: ["inputRadius": postBlur])
        .cropped(to: extent)
    }

    // Subject alpha: erode a bit so the white border covers jaggies.
    let subjectBase = alphaGray
      .clampedToExtent()
      .applyingFilter("CIGaussianBlur", parameters: ["inputRadius": max(1.2, min(3.2, smoothingRadius * 0.55))])
      .cropped(to: extent)

    var subjectGray = subjectBase.applyingFilter("CIMorphologyMinimum", parameters: [
      "inputRadius": insetPx + subjectSmoothPx
    ])
    .cropped(to: extent)

    if subjectSmoothPx > 0 {
      subjectGray = subjectGray.applyingFilter("CIMorphologyMaximum", parameters: [
        "inputRadius": subjectSmoothPx
      ])
      .cropped(to: extent)
    }

    if postBlur > 0.2 {
      subjectGray = subjectGray
        .clampedToExtent()
        .applyingFilter("CIGaussianBlur", parameters: ["inputRadius": min(2.2, postBlur * 0.55)])
        .cropped(to: extent)
    }

    let subjectMask = makeWhiteAlpha(fromGray: subjectGray)
    let borderMask = makeWhiteAlpha(fromGray: borderGray)

    // Subject (original masked by alpha)
    let subject = originalCropped.applyingFilter("CIBlendWithAlphaMask", parameters: [
      kCIInputBackgroundImageKey: transparent,
      kCIInputMaskImageKey: subjectMask
    ])

    // Border ring: keep only outside the subject mask.
    let borderRing = borderMask.applyingFilter("CISourceOutCompositing", parameters: [
      kCIInputBackgroundImageKey: subjectMask
    ])

    let composite = subject.composited(over: borderRing)

    let scaled = scaleToMaxDimension(composite, maxDimension: params.maxOutputDimension)

    let renderRect = scaled.extent.integral
    guard let cgImage = ciContext.createCGImage(scaled, from: renderRect) else {
      throw StickerVisionError("ERR_STICKER_VISION_RENDER", "生成贴纸失败")
    }

    let outputURL = try makeStickerOutputURL()
    try writePNG(cgImage, to: outputURL)

    var result = RenderStickerResult()
    result.stickerUri = outputURL.absoluteString
    result.width = cgImage.width
    result.height = cgImage.height
    return result
  }

  // MARK: - Helpers

  private func makeAlphaGray(fromAlphaMask mask: CIImage) -> CIImage {
    // RGB = alpha, A = 1
    return mask.applyingFilter("CIColorMatrix", parameters: [
      "inputRVector": CIVector(x: 0, y: 0, z: 0, w: 1),
      "inputGVector": CIVector(x: 0, y: 0, z: 0, w: 1),
      "inputBVector": CIVector(x: 0, y: 0, z: 0, w: 1),
      "inputAVector": CIVector(x: 0, y: 0, z: 0, w: 0),
      "inputBiasVector": CIVector(x: 0, y: 0, z: 0, w: 1)
    ])
  }

  private func makeWhiteAlpha(fromGray gray: CIImage) -> CIImage {
    // RGB = 1, A = gray.r
    return gray.applyingFilter("CIColorMatrix", parameters: [
      "inputRVector": CIVector(x: 0, y: 0, z: 0, w: 0),
      "inputGVector": CIVector(x: 0, y: 0, z: 0, w: 0),
      "inputBVector": CIVector(x: 0, y: 0, z: 0, w: 0),
      "inputAVector": CIVector(x: 1, y: 0, z: 0, w: 0),
      "inputBiasVector": CIVector(x: 1, y: 1, z: 1, w: 0)
    ])
  }

  private func parseFileURL(_ uri: String) throws -> URL {
    if let url = URL(string: uri), url.scheme == "file" {
      return url
    }
    if uri.hasPrefix("/") {
      return URL(fileURLWithPath: uri)
    }
    throw StickerVisionError("ERR_STICKER_VISION_URI", "不支持的 URI: \(uri)")
  }

  private func readOrientation(from url: URL) -> CGImagePropertyOrientation {
    guard let source = CGImageSourceCreateWithURL(url as CFURL, nil),
          let props = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any],
          let raw = props[kCGImagePropertyOrientation] as? UInt32,
          let orientation = CGImagePropertyOrientation(rawValue: raw)
    else {
      return .up
    }
    return orientation
  }

  private func computeBBox(fromScaledMask mask: CVPixelBuffer) throws -> BBoxPx {
    let width = CVPixelBufferGetWidth(mask)
    let height = CVPixelBufferGetHeight(mask)
    let pixelFormat = CVPixelBufferGetPixelFormatType(mask)

    CVPixelBufferLockBaseAddress(mask, .readOnly)
    defer { CVPixelBufferUnlockBaseAddress(mask, .readOnly) }

    guard let baseAddress = CVPixelBufferGetBaseAddress(mask) else {
      throw StickerVisionError("ERR_STICKER_VISION_MASK", "无法读取 mask 数据")
    }

    let bytesPerRow = CVPixelBufferGetBytesPerRow(mask)
    var minX = width
    var minY = height
    var maxX = 0
    var maxY = 0

    func consider(x: Int, y: Int) {
      if x < minX { minX = x }
      if y < minY { minY = y }
      if x > maxX { maxX = x }
      if y > maxY { maxY = y }
    }

    switch pixelFormat {
    case kCVPixelFormatType_OneComponent32Float:
      for y in 0..<height {
        let row = baseAddress.advanced(by: y * bytesPerRow).assumingMemoryBound(to: Float.self)
        for x in 0..<width {
          if row[x] > 0.5 {
            consider(x: x, y: y)
          }
        }
      }
    case kCVPixelFormatType_OneComponent8:
      for y in 0..<height {
        let row = baseAddress.advanced(by: y * bytesPerRow).assumingMemoryBound(to: UInt8.self)
        for x in 0..<width {
          if row[x] > 127 {
            consider(x: x, y: y)
          }
        }
      }
    default:
      // Best-effort: interpret as bytes.
      for y in 0..<height {
        let row = baseAddress.advanced(by: y * bytesPerRow).assumingMemoryBound(to: UInt8.self)
        for x in 0..<width {
          if row[x] > 0 {
            consider(x: x, y: y)
          }
        }
      }
    }

    if minX == width || minY == height {
      throw StickerVisionError("ERR_STICKER_VISION_NO_SUBJECT", "未检测到主体，请重拍")
    }

    var bbox = BBoxPx()
    bbox.x = minX
    bbox.y = minY
    bbox.width = max(1, maxX - minX + 1)
    bbox.height = max(1, maxY - minY + 1)
    return bbox
  }

  private func writeAlphaMaskPNG(fromScaledMask mask: CVPixelBuffer) throws -> URL {
    let ciMask = CIImage(cvPixelBuffer: mask)
    // Light smoothing to reduce jaggies in UI preview.
    let smoothed = ciMask
      .clampedToExtent()
      .applyingFilter("CIGaussianBlur", parameters: ["inputRadius": 2.2])
      .cropped(to: ciMask.extent)

    let rgba = smoothed.applyingFilter("CIColorMatrix", parameters: [
      "inputRVector": CIVector(x: 0, y: 0, z: 0, w: 0),
      "inputGVector": CIVector(x: 0, y: 0, z: 0, w: 0),
      "inputBVector": CIVector(x: 0, y: 0, z: 0, w: 0),
      "inputAVector": CIVector(x: 1, y: 0, z: 0, w: 0),
      "inputBiasVector": CIVector(x: 1, y: 1, z: 1, w: 0)
    ])

    let renderRect = rgba.extent.integral
    guard let cgImage = ciContext.createCGImage(rgba, from: renderRect) else {
      throw StickerVisionError("ERR_STICKER_VISION_MASK", "无法生成 mask 图像")
    }

    let caches = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask).first!
    let dir = caches.appendingPathComponent("stickertap-masks", isDirectory: true)
    try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true, attributes: nil)

    let url = dir.appendingPathComponent(UUID().uuidString).appendingPathExtension("png")
    try writePNG(cgImage, to: url)
    return url
  }

  private func makeStickerOutputURL() throws -> URL {
    let documents = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first!
    let dir = documents.appendingPathComponent("stickers", isDirectory: true)
    try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true, attributes: nil)
    return dir.appendingPathComponent(UUID().uuidString).appendingPathExtension("png")
  }

  private func writePNG(_ cgImage: CGImage, to url: URL) throws {
    guard let destination = CGImageDestinationCreateWithURL(url as CFURL, UTType.png.identifier as CFString, 1, nil) else {
      throw StickerVisionError("ERR_STICKER_VISION_IO", "无法创建输出文件")
    }
    CGImageDestinationAddImage(destination, cgImage, nil)
    if !CGImageDestinationFinalize(destination) {
      throw StickerVisionError("ERR_STICKER_VISION_IO", "写入 PNG 失败")
    }
  }

  private func paddedCropRect(bboxTopLeft: BBoxPx, imageExtent: CGRect, paddingPx: Int) -> CGRect {
    let padding = CGFloat(max(0, paddingPx))

    let x = CGFloat(bboxTopLeft.x)
    let yTop = CGFloat(bboxTopLeft.y)
    let w = CGFloat(bboxTopLeft.width)
    let h = CGFloat(bboxTopLeft.height)

    // Convert from top-left origin (pixel buffer) to CoreImage's bottom-left origin.
    let y = imageExtent.maxY - yTop - h
    let rect = CGRect(x: x - padding, y: y - padding, width: w + padding * 2, height: h + padding * 2)
    return rect.intersection(imageExtent)
  }

  private func scaleToMaxDimension(_ image: CIImage, maxDimension: Int) -> CIImage {
    guard maxDimension > 0 else { return image }
    let extent = image.extent
    let currentMax = max(extent.width, extent.height)
    if currentMax <= CGFloat(maxDimension) { return image }

    let scale = CGFloat(maxDimension) / currentMax
    return image.applyingFilter("CILanczosScaleTransform", parameters: [
      kCIInputScaleKey: scale,
      kCIInputAspectRatioKey: 1.0
    ])
  }
}
