package com.arcanasense.daily

import java.time.Duration
import java.time.LocalDate
import java.time.ZonedDateTime
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class DailyCalendarTest {
  @Test fun calendarMatchesTheApp() {
    assertEquals(11, DailyCalendar.arcanum(LocalDate.of(1970, 1, 1)))
    assertEquals(10, DailyCalendar.arcanum(LocalDate.of(1969, 12, 31)))
    assertEquals(7, DailyCalendar.arcanum(LocalDate.of(2026, 11, 14)))
    assertEquals(22, DailyCalendar.arcanum(LocalDate.of(2030, 1, 5)))
  }

  @Test fun personalDayMatchesTheBookExample() {
    assertEquals(6, DailyCalendar.personal(LocalDate.of(2023, 9, 20), LocalDate.of(1978, 3, 11)))
    assertEquals(null, DailyCalendar.parseBirth("14.06.1987"))
    assertEquals(LocalDate.of(1987, 6, 14), DailyCalendar.parseBirth("1987-06-14"))
  }

  @Test fun dailyReminderFollowsLocalClockAcrossDaylightSaving() {
    val spring = ZonedDateTime.parse("2026-03-28T09:00:00+01:00[Europe/Berlin]")
    val autumn = ZonedDateTime.parse("2026-10-24T09:00:00+02:00[Europe/Berlin]")
    assertEquals(23L, Duration.between(spring, DailyCalendar.next(spring, 9, 0)).toHours())
    assertEquals(25L, Duration.between(autumn, DailyCalendar.next(autumn, 9, 0)).toHours())
  }

  @Test fun nextReminderUsesTodayOnlyBeforeTheChosenTime() {
    val before = ZonedDateTime.parse("2026-11-09T08:59:00+03:00[Europe/Moscow]")
    assertEquals("2026-11-09T09:00+03:00[Europe/Moscow]", DailyCalendar.next(before, 9, 0).toString())
    assertEquals("2026-11-10T00:00+03:00[Europe/Moscow]", DailyCalendar.next(before, 0, 0).toString())
  }

  @Test fun overdueAlarmNeverDeliversBeforeTheNewLocalTime() {
    val before = ZonedDateTime.parse("2026-11-11T08:59:40+03:00[Europe/Moscow]")
    assertFalse(DailyCalendar.timeReached(before, 9, 0))
    assertTrue(DailyCalendar.timeReached(before.plusSeconds(20), 9, 0))
  }
}
