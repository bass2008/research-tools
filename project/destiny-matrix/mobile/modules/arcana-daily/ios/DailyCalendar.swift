import Foundation

// The same arithmetic as android/.../DailyCalendar.kt and src/daily/dayMatrix.ts
enum DailyCalendar {
  // the general energy of the date: the centre of the chart of the date alone
  static func arcanum(day: Int, month: Int, year: Int) -> Int {
    let a = fold(day), b = fold(month), c = fold(digits(year))
    let d = fold(a + b + c)
    return fold(a + b + c + d)
  }

  // the date added to the birth date part by part
  static func personal(day: Int, month: Int, year: Int, birth: DateComponents) -> Int {
    let a = fold(day + (birth.day ?? 0)), b = fold(month + (birth.month ?? 0)), c = fold(digits(year + (birth.year ?? 0)))
    let d = fold(a + b + c)
    return fold(a + b + c + d)
  }

  static func parseBirth(_ value: String?) -> DateComponents? {
    guard let value, value.range(of: #"^\d{4}-\d{2}-\d{2}$"#, options: .regularExpression) != nil else { return nil }
    let parts = value.split(separator: "-").compactMap { Int($0) }
    var components = DateComponents(year: parts[0], month: parts[1], day: parts[2])
    components.calendar = Calendar(identifier: .gregorian)
    return components.isValidDate ? components : nil
  }

  private static func digits(_ value: Int) -> Int { String(value).compactMap(\.wholeNumberValue).reduce(0, +) }

  private static func fold(_ value: Int) -> Int {
    var n = value
    while n > 22 { n = digits(n) }
    return n
  }
}
