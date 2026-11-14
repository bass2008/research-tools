package com.arcanasense.daily

import java.time.LocalDate
import java.time.LocalTime
import java.time.ZonedDateTime

object DailyCalendar {
  // The general energy of the date (lib/yearMatrix generalDay): the centre of the chart of the date alone.
  fun arcanum(date: LocalDate): Int {
    val a = fold(date.dayOfMonth)
    val b = fold(date.monthValue)
    val c = fold(digits(date.year))
    val d = fold(a + b + c)
    return fold(a + b + c + d)
  }

  // Same as src/daily/dayMatrix.ts: the date is added to the birth date part by part.
  fun personal(date: LocalDate, birth: LocalDate): Int {
    val a = fold(date.dayOfMonth + birth.dayOfMonth)
    val b = fold(date.monthValue + birth.monthValue)
    val c = fold(digits(date.year + birth.year))
    val d = fold(a + b + c)
    return fold(a + b + c + d)
  }

  fun parseBirth(value: String?): LocalDate? =
    if (value == null || !Regex("""\d{4}-\d{2}-\d{2}""").matches(value)) null
    else runCatching { LocalDate.parse(value) }.getOrNull()

  private fun digits(value: Int): Int = value.toString().sumOf { it - '0' }

  private fun fold(value: Int): Int {
    var n = value
    while (n > 22) n = digits(n)
    return n
  }

  fun timeReached(now: ZonedDateTime, hour: Int, minute: Int): Boolean =
    !now.toLocalTime().isBefore(LocalTime.of(hour, minute))

  fun next(now: ZonedDateTime, hour: Int, minute: Int): ZonedDateTime {
    val today = now.toLocalDate().atTime(hour, minute).atZone(now.zone)
    return if (today.isAfter(now)) today else now.toLocalDate().plusDays(1).atTime(hour, minute).atZone(now.zone)
  }
}
