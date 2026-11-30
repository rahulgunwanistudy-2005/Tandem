// tandem-afm: one Apple Foundation Models inference per request, over JSON lines on stdin/stdout.
//
// Request:  {"id":"1","op":"availability"}
//           {"id":"2","op":"generate","system":"…","prompt":"…","schema":{…JSON Schema…}?}
// Response: {"id":"1","ok":true,"availability":"available"}
//           {"id":"2","ok":true,"text":"…","model":"apple-system-language-model","ms":1234}
//           {"id":"2","ok":false,"code":"GUARDRAIL","message":"…"}
//
// Integrity: every session is created on `SystemLanguageModel.default`, Apple's on-device model.
// The process has no network code; Apple's Private Cloud Compute model is a different type
// (`PrivateCloudComputeLanguageModel`) that is never constructed here. So "model" is reported as
// the on-device system model only because no other model can have produced the answer.
//
// A fresh session per request: sessions keep history, and a job must not see an earlier one.

import Foundation
import FoundationModels

let ON_DEVICE_MODEL = "apple-system-language-model"

struct Failure: Error {
  let code: String
  let message: String
}

func availabilityString() -> String {
  switch SystemLanguageModel.default.availability {
  case .available: return "available"
  case .unavailable(.modelNotReady): return "downloading"
  case .unavailable(.appleIntelligenceNotEnabled): return "unavailable:apple-intelligence-off"
  case .unavailable(.deviceNotEligible): return "unavailable:device-not-eligible"
  case .unavailable(let other): return "unavailable:\(other)"
  }
}

/// JSON Schema (the subset Tandem features use) → Foundation Models dynamic schema, so the device
/// gets the same constrained decoding Chrome gets from `responseConstraint`.
/// object/properties/required, string (+enum), number, integer, boolean, array, `nullable`.
func dynamicSchema(_ s: [String: Any], name: String) throws -> DynamicGenerationSchema {
  let type = s["type"] as? String
  switch type {
  case "object":
    let props = s["properties"] as? [String: Any] ?? [:]
    let required = Set(s["required"] as? [String] ?? [])
    let properties = try props.keys.sorted().map { key -> DynamicGenerationSchema.Property in
      let p = props[key] as? [String: Any] ?? [:]
      let nullable = (p["nullable"] as? Bool) == true
      return DynamicGenerationSchema.Property(
        name: key,
        description: p["description"] as? String,
        schema: try dynamicSchema(p, name: "\(name)_\(key)"),
        isOptional: nullable || !required.contains(key))
    }
    // Explicit nil: a nullable field comes back as `null`, not missing, matching the JSON Schema.
    return DynamicGenerationSchema(
      name: name, description: s["description"] as? String,
      representNilExplicitlyInGeneratedContent: true, properties: properties)
  case "string":
    if let choices = s["enum"] as? [String] {
      return DynamicGenerationSchema(name: name, anyOf: choices)
    }
    return DynamicGenerationSchema(type: String.self)
  case "number": return DynamicGenerationSchema(type: Double.self)
  case "integer": return DynamicGenerationSchema(type: Int.self)
  case "boolean": return DynamicGenerationSchema(type: Bool.self)
  case "array":
    let items = s["items"] as? [String: Any] ?? ["type": "string"]
    return DynamicGenerationSchema(
      arrayOf: try dynamicSchema(items, name: "\(name)_item"),
      minimumElements: s["minItems"] as? Int, maximumElements: s["maxItems"] as? Int)
  default:
    throw Failure(code: "SCHEMA_INVALID", message: "unsupported schema type \(type ?? "nil")")
  }
}

func code(for error: Error) -> Failure {
  if let f = error as? Failure { return f }
  if let g = error as? LanguageModelSession.GenerationError {
    let message = String(describing: g)
    switch g {
    case .exceededContextWindowSize: return Failure(code: "INPUT_TOO_LONG", message: message)
    case .assetsUnavailable: return Failure(code: "MODEL_UNAVAILABLE", message: message)
    case .guardrailViolation: return Failure(code: "GUARDRAIL", message: message)
    case .rateLimited: return Failure(code: "BUSY", message: message)
    case .decodingFailure: return Failure(code: "SCHEMA_INVALID", message: message)
    case .unsupportedLanguageOrLocale: return Failure(code: "UNKNOWN", message: message)
    default: return Failure(code: "UNKNOWN", message: message)
    }
  }
  return Failure(code: "UNKNOWN", message: String(describing: error))
}

func generate(_ req: [String: Any]) async throws -> (String, Int) {
  guard case .available = SystemLanguageModel.default.availability else {
    throw Failure(code: "MODEL_UNAVAILABLE", message: availabilityString())
  }
  let system = req["system"] as? String ?? ""
  let prompt = req["prompt"] as? String ?? ""
  let session = LanguageModelSession(
    model: SystemLanguageModel.default, instructions: system.isEmpty ? nil : system)
  let t0 = Date()
  let text: String
  if let schema = req["schema"] as? [String: Any] {
    let gs = try GenerationSchema(root: try dynamicSchema(schema, name: "Output"), dependencies: [])
    let r = try await session.respond(to: prompt, schema: gs)
    text = r.content.jsonString
  } else {
    text = try await session.respond(to: prompt).content
  }
  return (text, Int(Date().timeIntervalSince(t0) * 1000))
}

func emit(_ obj: [String: Any]) {
  guard let data = try? JSONSerialization.data(withJSONObject: obj),
    let line = String(data: data, encoding: .utf8)
  else { return }
  FileHandle.standardOutput.write(Data((line + "\n").utf8))
}

// Requests are handled one at a time: on-device inference is single-stream.
while let line = readLine(strippingNewline: true) {
  guard let data = line.data(using: .utf8),
    let req = try? JSONSerialization.jsonObject(with: data) as? [String: Any]
  else { continue }
  let id = req["id"] as? String ?? ""
  switch req["op"] as? String {
  case "availability":
    emit(["id": id, "ok": true, "availability": availabilityString()])
  case "generate":
    do {
      let (text, ms) = try await generate(req)
      emit(["id": id, "ok": true, "text": text, "model": ON_DEVICE_MODEL, "ms": ms])
    } catch {
      let f = code(for: error)
      emit(["id": id, "ok": false, "code": f.code, "message": String(f.message.prefix(300))])
    }
  default:
    emit(["id": id, "ok": false, "code": "UNKNOWN", "message": "unknown op"])
  }
}
