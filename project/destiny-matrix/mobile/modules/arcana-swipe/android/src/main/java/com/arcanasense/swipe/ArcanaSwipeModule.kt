package com.arcanasense.swipe

import android.content.Context
import android.graphics.Rect
import android.view.MotionEvent
import android.view.View
import android.view.ViewConfiguration
import android.view.ViewGroup
import expo.modules.kotlin.AppContext
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.views.ExpoView
import kotlin.math.abs

class ArcanaSwipeModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("ArcanaSwipe")
    View(SwipeLockView::class) {
      Prop("mode") { view: SwipeLockView, mode: String -> view.mode = mode }
    }
  }
}

// The tab pager (Compose) takes any move past the touch slop sideways, never looking at the vertical part, and a
// real finger drifts sideways by itself as it lands. While the pager is still moving (settling after a turn,
// relaxing its edge stretch) it also takes every new touch whole, so the page under it does not scroll at all.
//
// `gate`, around the pager: a touch on a page goes straight to that page, past the pager, with its sideways part
// hidden until the direction is clear. A clearly sideways move (under ~27° to the horizontal, past twice the
// slop) is given to a row under the finger that can still scroll that way, otherwise handed over to the pager as
// a new touch from that point. Touches outside the pages (the tab bar) and handed-over swipes reach the pager with
// their height held, so a page scroll cannot break a turn halfway.
// `page` marks a tab's page for the gate. `row` keeps a scroll down from a horizontal row inside a page.
class SwipeLockView(context: Context, appContext: AppContext) : ExpoView(context, appContext) {
  var mode = "gate"
    set(value) {
      field = value
      if (value == "page" && isAttachedToWindow) pages.add(this) else pages.remove(this)
    }
  private val slop = ViewConfiguration.get(context).scaledTouchSlop.toFloat()
  private var startX = 0f
  private var startY = 0f
  private var axis = NONE
  private var page: View? = null

  override fun onAttachedToWindow() {
    super.onAttachedToWindow()
    if (mode == "page") pages.add(this)
  }

  override fun onDetachedFromWindow() {
    pages.remove(this)
    super.onDetachedFromWindow()
  }

  // A pressable under the finger asks every parent not to intercept, late, from the JS thread: whether the pager
  // still heard a swipe that began on it was a matter of timing. A page keeps such requests for its own views.
  override fun requestDisallowInterceptTouchEvent(disallowIntercept: Boolean) {
    if (mode != "page") super.requestDisallowInterceptTouchEvent(disallowIntercept)
  }

  override fun dispatchTouchEvent(event: MotionEvent): Boolean = when (mode) {
    "gate" -> gate(event)
    "row" -> row(event)
    else -> super.dispatchTouchEvent(event)
  }

  private fun row(event: MotionEvent): Boolean {
    if (event.pointerCount != 1) return super.dispatchTouchEvent(event)
    when (event.actionMasked) {
      MotionEvent.ACTION_DOWN -> start(event)
      MotionEvent.ACTION_MOVE -> if (axis == NONE) {
        val dx = abs(event.x - startX)
        val dy = abs(event.y - startY)
        axis = when {
          dy * 3 >= dx && dy > slop / 2 -> UPRIGHT
          dx > slop * 0.75f -> SIDEWAYS
          else -> NONE
        }
      }
    }
    return if (axis == UPRIGHT && event.actionMasked == MotionEvent.ACTION_MOVE) true else super.dispatchTouchEvent(event)
  }

  private fun gate(event: MotionEvent): Boolean {
    if (event.actionMasked == MotionEvent.ACTION_DOWN) {
      start(event)
      page = pageUnder(event)
    }
    val target = page ?: return throughPager(event)
    if (event.pointerCount == 1 && event.actionMasked == MotionEvent.ACTION_MOVE && axis == NONE) {
      decide(event)
      if (axis == SIDEWAYS && !rowTakes(target, if (event.x < startX) 1 else -1)) return handOver(target, event)
    }
    val end = event.actionMasked == MotionEvent.ACTION_UP || event.actionMasked == MotionEvent.ACTION_CANCEL
    val shown = if (axis == SIDEWAYS || event.pointerCount != 1) MotionEvent.obtain(event) else shown(event)
    val handled = forward(target, shown)
    if (end) {
      release(target)
      page = null
    }
    return handled
  }

  private fun throughPager(event: MotionEvent): Boolean {
    if (event.pointerCount != 1) return super.dispatchTouchEvent(event)
    if (event.actionMasked == MotionEvent.ACTION_MOVE && axis == NONE) decide(event)
    if (event.actionMasked == MotionEvent.ACTION_DOWN || (axis == SIDEWAYS && event.y == startY)) return super.dispatchTouchEvent(event)
    val shown = shown(event)
    return try { super.dispatchTouchEvent(shown) } finally { shown.recycle() }
  }

  // the page lets the swipe go, and the pager gets it as a touch that has just landed here
  private fun handOver(target: View, event: MotionEvent): Boolean {
    val cancel = MotionEvent.obtain(event).also { it.action = MotionEvent.ACTION_CANCEL }
    forward(target, cancel)
    release(target)
    page = null
    start(event)
    axis = SIDEWAYS
    val down = rebuilt(event, MotionEvent.ACTION_DOWN, event.eventTime)
    return try { super.dispatchTouchEvent(down) } finally { down.recycle() }
  }

  // a view that asked its parents not to intercept left that flag in Compose's holder of the page; a later swipe
  // through the pager would find it set and not turn
  private fun release(target: View) = target.parent?.requestDisallowInterceptTouchEvent(false)

  private fun start(event: MotionEvent) {
    startX = event.x
    startY = event.y
    axis = NONE
  }

  private fun decide(event: MotionEvent) {
    val dx = abs(event.x - startX)
    val dy = abs(event.y - startY)
    axis = when {
      dx > slop * 2 && dx > dy * 2 -> SIDEWAYS
      dy > slop -> UPRIGHT
      else -> NONE
    }
  }

  private fun windowPoint(): Pair<Int, Int> {
    val at = IntArray(2)
    getLocationInWindow(at)
    return Pair(at[0] + startX.toInt(), at[1] + startY.toInt())
  }

  private fun pageUnder(event: MotionEvent): View? {
    if (event.pointerCount != 1) return null
    val (x, y) = windowPoint()
    val area = Rect()
    return pages.firstOrNull { it.isShown && it.getGlobalVisibleRect(area) && area.contains(x, y) }
  }

  private fun rowTakes(target: View, direction: Int): Boolean {
    val (x, y) = windowPoint()
    val area = Rect()
    fun find(view: View): Boolean {
      if (!view.isShown || !view.getGlobalVisibleRect(area) || !area.contains(x, y)) return false
      if (view !== target && view.canScrollHorizontally(direction)) return true
      if (view is ViewGroup) for (i in view.childCount - 1 downTo 0) if (find(view.getChildAt(i))) return true
      return false
    }
    return find(target)
  }

  private fun forward(target: View, event: MotionEvent): Boolean {
    val from = IntArray(2)
    val to = IntArray(2)
    getLocationOnScreen(from)
    target.getLocationOnScreen(to)
    event.offsetLocation((from[0] - to[0]).toFloat(), (from[1] - to[1]).toFloat())
    return try { target.dispatchTouchEvent(event) } finally { event.recycle() }
  }

  // Compose reads the screen position of a touch (rawX), which setLocation leaves as it was: the event is rebuilt,
  // its history kept for the scroll's fling speed. Its sideways part is hidden, or its height, once it is a swipe.
  private fun shown(event: MotionEvent): MotionEvent {
    val toRawX = event.rawX - event.x
    val toRawY = event.rawY - event.y
    val props = arrayOf(MotionEvent.PointerProperties().also { event.getPointerProperties(0, it) })
    fun coords(history: Int) = arrayOf(MotionEvent.PointerCoords().also {
      if (history < 0) event.getPointerCoords(0, it) else event.getHistoricalPointerCoords(0, history, it)
      it.x = (if (axis == SIDEWAYS) it.x else startX) + toRawX
      it.y = (if (axis == SIDEWAYS) startY else it.y) + toRawY
    })
    val first = if (event.historySize > 0) 0 else -1
    val out = MotionEvent.obtain(event.downTime, if (first < 0) event.eventTime else event.getHistoricalEventTime(0),
      event.action, 1, props, coords(first), event.metaState, event.buttonState, event.xPrecision, event.yPrecision,
      event.deviceId, event.edgeFlags, event.source, event.flags)
    for (h in 1 until event.historySize) out.addBatch(event.getHistoricalEventTime(h), coords(h), event.metaState)
    if (first >= 0) out.addBatch(event.eventTime, coords(-1), event.metaState)
    out.offsetLocation(-toRawX, -toRawY)
    return out
  }

  private fun rebuilt(event: MotionEvent, action: Int, downTime: Long): MotionEvent {
    val toRawX = event.rawX - event.x
    val toRawY = event.rawY - event.y
    val props = arrayOf(MotionEvent.PointerProperties().also { event.getPointerProperties(0, it) })
    val coords = arrayOf(MotionEvent.PointerCoords().also {
      event.getPointerCoords(0, it)
      it.x += toRawX
      it.y += toRawY
    })
    val out = MotionEvent.obtain(downTime, event.eventTime, action, 1, props, coords, event.metaState, event.buttonState,
      event.xPrecision, event.yPrecision, event.deviceId, event.edgeFlags, event.source, event.flags)
    out.offsetLocation(-toRawX, -toRawY)
    return out
  }

  // children are placed by React Native, not by LinearLayout
  override fun onLayout(changed: Boolean, left: Int, top: Int, right: Int, bottom: Int) = Unit

  private companion object {
    const val NONE = 0
    const val UPRIGHT = 1
    const val SIDEWAYS = 2
    val pages = LinkedHashSet<SwipeLockView>()
  }
}
