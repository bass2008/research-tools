import ExpoModulesCore

// The iOS side of src/native/push.ts: the channel is APNs, its project the APNs environment
public class ArcanaPushModule: Module {
  static weak var live: ArcanaPushModule?

  public func definition() -> ModuleDefinition {
    Name("ArcanaPush")
    Events("onPush")
    OnCreate {
      ArcanaPushModule.live = self
    }
    Function("provider") { PushCenter.environment == nil ? "" : "apns" }
    Function("project") { PushCenter.environment ?? "" }
    AsyncFunction("available") { PushCenter.environment != nil }
    AsyncFunction("token") { (promise: Promise) in
      PushCenter.shared.requestToken(promise)
    }
    // the server forgets the token on sign-out; iOS keeps one token per install and gives it to the next account
    AsyncFunction("deleteToken") {}
  }
}
