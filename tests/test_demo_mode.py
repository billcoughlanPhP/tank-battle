"""
Tank Battle - Demo Mode E2E Tests
=================================

Comprehensive Playwright tests for the Arcade Demo Mode feature.

Test Coverage:
1. Demo overlay visibility and styling
2. Demo text animations (blinking "DEMO")
3. Game visibility through semi-transparent overlay
4. Click interactions (overlay click, NEW GAME button)
5. Status bar accessibility (not covered by overlay)
6. Winner overlay suppression in demo mode
7. Demo bot activity (tanks moving, shooting)
8. Auto-restart after game end
9. API integration (demo/start, demo/stop endpoints)
10. Isolated demo mode (frozen timer, invulnerable tanks)

Prerequisites:
- Server running at http://localhost:3001
- Client running at http://localhost:8888

Usage:
    pytest test_demo_mode.py -v
"""

import pytest
import time
import re
from playwright.sync_api import Page, expect

# Import from shared modules
from .api_client import (
    CLIENT_URL, SERVER_URL,
    start_demo_mode, stop_demo_mode, get_game_state, create_new_game
)


# ============================================================================
# Test Class: Demo Overlay Visibility
# ============================================================================

class TestDemoOverlayVisibility:
    """Tests for demo overlay appearance and visibility."""

    def test_demo_overlay_shown_when_demo_active(self, page: Page):
        """Demo overlay should be visible when demo mode is active."""
        page.goto(CLIENT_URL)
        page.wait_for_load_state("networkidle")

        start_demo_mode()
        page.wait_for_timeout(1500)

        overlay = page.locator("#demo-overlay")
        expect(overlay).to_be_visible()
        expect(overlay).to_have_class(re.compile(r"show"))

    def test_demo_overlay_hidden_when_demo_inactive(self, page: Page):
        """Demo overlay should be hidden when demo mode is not active."""
        page.goto(CLIENT_URL)
        page.wait_for_load_state("networkidle")

        stop_demo_mode()
        page.wait_for_timeout(1000)

        overlay = page.locator("#demo-overlay")
        expect(overlay).not_to_have_class(re.compile(r"show"))

    def test_demo_text_content(self, page: Page):
        """Demo overlay should show 'DEMO' and 'Klicken um zu spielen'."""
        page.goto(CLIENT_URL)
        start_demo_mode()
        page.wait_for_timeout(1500)

        demo_text = page.locator(".demo-text")
        expect(demo_text).to_have_text("DEMO")

        subtitle = page.locator(".demo-subtitle")
        expect(subtitle).to_have_text("Klicken um zu spielen")

    def test_demo_overlay_is_semi_transparent(self, page: Page):
        """Demo overlay should be semi-transparent (game visible in background)."""
        page.goto(CLIENT_URL)
        start_demo_mode()
        page.wait_for_timeout(1500)

        overlay = page.locator("#demo-overlay")
        bg_color = overlay.evaluate("el => getComputedStyle(el).backgroundColor")
        assert "rgba" in bg_color or "transparent" in bg_color or float(bg_color.split(",")[-1].strip(")")) < 1

    def test_game_canvas_visible_behind_overlay(self, page: Page):
        """Game canvas should still be visible behind the overlay."""
        page.goto(CLIENT_URL)
        start_demo_mode()
        page.wait_for_timeout(1500)

        canvas = page.locator("#game-canvas")
        expect(canvas).to_be_visible()

        box = canvas.bounding_box()
        assert box is not None
        assert box["width"] > 0
        assert box["height"] > 0


# ============================================================================
# Test Class: Demo Overlay Interactions
# ============================================================================

class TestDemoOverlayInteractions:
    """Tests for clicking on demo overlay and related interactions."""

    def test_click_overlay_stops_demo(self, page: Page):
        """Clicking on demo overlay should stop demo mode."""
        page.goto(CLIENT_URL)
        start_demo_mode()
        page.wait_for_timeout(1500)

        state = get_game_state()
        assert state.get("demoMode") is True

        overlay = page.locator("#demo-overlay")
        overlay.click()
        page.wait_for_timeout(2000)

        state = get_game_state()
        assert state.get("demoMode") is False
        expect(overlay).not_to_have_class(re.compile(r"show"))

    def test_click_overlay_creates_new_game(self, page: Page):
        """Clicking overlay should create a new game with API keys shown."""
        page.goto(CLIENT_URL)
        start_demo_mode()
        page.wait_for_timeout(1500)

        dialog_message = []
        page.on("dialog", lambda d: (dialog_message.append(d.message), d.accept()))

        overlay = page.locator("#demo-overlay")
        overlay.click()
        page.wait_for_timeout(2000)

        assert len(dialog_message) > 0
        assert "tank1" in dialog_message[0].lower() or "api" in dialog_message[0].lower()

    def test_new_game_button_stops_demo(self, page: Page):
        """NEW GAME button should also stop demo mode."""
        page.goto(CLIENT_URL)
        start_demo_mode()
        page.wait_for_timeout(1500)

        page.on("dialog", lambda d: d.accept())

        new_game_btn = page.locator("#new-game-btn")
        new_game_btn.click()
        page.wait_for_timeout(2000)

        state = get_game_state()
        assert state.get("demoMode") is False

    def test_overlay_has_pointer_cursor(self, page: Page):
        """Demo overlay should show pointer cursor to indicate clickability."""
        page.goto(CLIENT_URL)
        start_demo_mode()
        page.wait_for_timeout(1500)

        overlay = page.locator("#demo-overlay")
        cursor = overlay.evaluate("el => getComputedStyle(el).cursor")
        assert cursor == "pointer"


# ============================================================================
# Test Class: Status Bar Accessibility
# ============================================================================

class TestStatusBarAccessibility:
    """Tests to ensure status bar is not covered by demo overlay."""

    def test_status_bar_visible_during_demo(self, page: Page):
        """Status bar should be visible and accessible during demo."""
        page.goto(CLIENT_URL)
        start_demo_mode()
        page.wait_for_timeout(1500)

        info_bar = page.locator(".info-bar")
        expect(info_bar).to_be_visible()

        legend_bar = page.locator(".legend-bar")
        expect(legend_bar).to_be_visible()

    def test_status_bar_not_overlapped(self, page: Page):
        """Status bar should not be covered by demo overlay."""
        page.goto(CLIENT_URL)
        start_demo_mode()
        page.wait_for_timeout(1500)

        overlay = page.locator("#demo-overlay")
        info_bar = page.locator(".info-bar")

        overlay_box = overlay.bounding_box()
        info_box = info_bar.bounding_box()

        assert overlay_box is not None
        assert info_box is not None

        overlay_bottom = overlay_box["y"] + overlay_box["height"]
        info_top = info_box["y"]

        assert overlay_bottom <= info_top + 5, \
            f"Overlay bottom ({overlay_bottom}) overlaps info bar top ({info_top})"

    def test_time_display_exists_during_demo(self, page: Page):
        """Time display should exist during demo mode (frozen at 03:00)."""
        page.goto(CLIENT_URL)
        start_demo_mode()
        page.wait_for_timeout(1500)

        time_display = page.locator("#time-remaining")
        expect(time_display).to_have_count(1)
        expect(time_display).to_have_text("03:00")

    def test_score_limit_display_exists_during_demo(self, page: Page):
        """Score limit display should exist during demo mode."""
        page.goto(CLIENT_URL)
        start_demo_mode()
        page.wait_for_timeout(1500)

        score_display = page.locator("#score-limit")
        expect(score_display).to_have_count(1)


# ============================================================================
# Test Class: Demo Bot Activity
# ============================================================================

class TestDemoBotActivity:
    """Tests to verify demo bots are actually playing."""

    def test_game_status_shows_demo(self, page: Page):
        """Game status should show DEMO during demo mode."""
        page.goto(CLIENT_URL)
        start_demo_mode()
        page.wait_for_timeout(1500)

        status = page.locator("#game-status")
        expect(status).to_have_text("DEMO")

    def test_tanks_are_moving(self, page: Page):
        """Tanks should be moving during demo mode."""
        page.goto(CLIENT_URL)
        start_demo_mode()
        page.wait_for_timeout(1000)

        state1 = get_game_state()
        tank1_pos1 = (state1["tanks"][0]["x"], state1["tanks"][0]["y"])
        tank2_pos1 = (state1["tanks"][1]["x"], state1["tanks"][1]["y"])

        time.sleep(3)

        state2 = get_game_state()
        tank1_pos2 = (state2["tanks"][0]["x"], state2["tanks"][0]["y"])
        tank2_pos2 = (state2["tanks"][1]["x"], state2["tanks"][1]["y"])

        tank1_moved = tank1_pos1 != tank1_pos2
        tank2_moved = tank2_pos1 != tank2_pos2

        assert tank1_moved or tank2_moved, "Neither tank moved during demo"

    def test_tick_counter_increasing(self, page: Page):
        """Game tick counter should increase during demo."""
        page.goto(CLIENT_URL)
        start_demo_mode()
        page.wait_for_timeout(1000)

        state1 = get_game_state()
        tick1 = state1["tick"]

        time.sleep(2)

        state2 = get_game_state()
        tick2 = state2["tick"]

        assert tick2 > tick1, f"Tick didn't increase: {tick1} -> {tick2}"

    def test_timer_frozen_in_demo(self, page: Page):
        """Timer should be frozen during isolated demo mode."""
        page.goto(CLIENT_URL)
        start_demo_mode()
        page.wait_for_timeout(1500)

        time_el = page.locator("#time-remaining")
        time1 = time_el.text_content()

        page.wait_for_timeout(3000)

        time2 = time_el.text_content()

        assert time1 == time2, \
            f"Timer should be frozen in demo mode: {time1} -> {time2}"


# ============================================================================
# Test Class: Winner Overlay Suppression
# ============================================================================

class TestWinnerOverlaySuppression:
    """Tests to verify winner overlay is not shown during demo mode."""

    def test_winner_overlay_not_shown_in_demo(self, page: Page):
        """Winner overlay should not appear during demo mode game end."""
        page.goto(CLIENT_URL)
        start_demo_mode()

        page.wait_for_timeout(8000)

        winner_overlay = page.locator("#winner-overlay")

        state = get_game_state()
        if state.get("demoMode"):
            expect(winner_overlay).not_to_have_class(re.compile(r"show"))


# ============================================================================
# Test Class: Demo Auto-Restart
# ============================================================================

class TestDemoAutoRestart:
    """Tests for demo mode auto-restart after game end."""

    def test_demo_restarts_after_game_end(self, page: Page):
        """Demo should auto-restart after a game ends."""
        page.goto(CLIENT_URL)
        start_demo_mode()

        page.wait_for_timeout(5000)

        state1 = get_game_state()

        page.wait_for_timeout(7000)

        state2 = get_game_state()

        assert state2.get("demoMode") is True, "Demo mode should still be active after restart"
        assert state2.get("status") == "running", "Game should be running after restart"


# ============================================================================
# Test Class: CSS Animations
# ============================================================================

class TestCSSAnimations:
    """Tests for demo overlay CSS animations."""

    def test_demo_text_has_animation(self, page: Page):
        """DEMO text should have blinking animation."""
        page.goto(CLIENT_URL)
        start_demo_mode()
        page.wait_for_timeout(1500)

        demo_text = page.locator(".demo-text")
        animation = demo_text.evaluate("el => getComputedStyle(el).animation")

        assert animation and animation != "none", \
            f"DEMO text should have animation, got: {animation}"

    def test_demo_subtitle_has_animation(self, page: Page):
        """Subtitle should have pulsing animation."""
        page.goto(CLIENT_URL)
        start_demo_mode()
        page.wait_for_timeout(1500)

        subtitle = page.locator(".demo-subtitle")
        animation = subtitle.evaluate("el => getComputedStyle(el).animation")

        assert animation and animation != "none", \
            f"Subtitle should have animation, got: {animation}"


# ============================================================================
# Test Class: API Integration
# ============================================================================

class TestAPIIntegration:
    """Tests for demo mode API endpoints."""

    def test_demo_start_endpoint(self):
        """POST /game/demo/start should start demo mode."""
        stop_demo_mode()
        time.sleep(0.5)

        result = start_demo_mode()
        assert result.get("success") is True
        assert "demo" in result.get("message", "").lower()

        state = get_game_state()
        assert state.get("demoMode") is True

    def test_demo_stop_endpoint(self):
        """POST /game/demo/stop should stop demo mode."""
        start_demo_mode()
        time.sleep(0.5)

        result = stop_demo_mode()
        assert result.get("success") is True

        state = get_game_state()
        assert state.get("demoMode") is False

    def test_game_state_includes_demo_mode_flag(self):
        """GET /game/state should include demoMode flag."""
        state = get_game_state()
        assert "demoMode" in state, "Game state should include demoMode flag"
        assert isinstance(state["demoMode"], bool)


# ============================================================================
# Test Class: Edge Cases
# ============================================================================

class TestEdgeCases:
    """Tests for edge cases and error handling."""

    def test_multiple_demo_starts(self, page: Page):
        """Starting demo multiple times should not cause issues."""
        page.goto(CLIENT_URL)

        for _ in range(3):
            start_demo_mode()
            page.wait_for_timeout(500)

        state = get_game_state()
        assert state.get("demoMode") is True

        overlay = page.locator("#demo-overlay")
        expect(overlay).to_have_class(re.compile(r"show"))

    def test_stop_when_not_in_demo(self):
        """Stopping demo when not in demo mode should not error."""
        stop_demo_mode()
        time.sleep(0.5)

        result = stop_demo_mode()
        assert result.get("success") is True

    def test_new_game_during_demo_stops_demo(self, page: Page):
        """Creating a new game should stop demo mode."""
        page.goto(CLIENT_URL)
        start_demo_mode()
        page.wait_for_timeout(1500)

        create_new_game()
        page.wait_for_timeout(1000)

        state = get_game_state()
        assert state.get("demoMode") is False

    def test_page_refresh_during_demo(self, page: Page):
        """Refreshing page during demo should reconnect and show overlay."""
        page.goto(CLIENT_URL)
        start_demo_mode()
        page.wait_for_timeout(1500)

        page.reload()
        page.wait_for_load_state("networkidle")
        page.wait_for_timeout(1500)

        overlay = page.locator("#demo-overlay")
        expect(overlay).to_have_class(re.compile(r"show"))


# ============================================================================
# Test Class: Isolated Demo Mode
# ============================================================================

class TestIsolatedDemoMode:
    """
    Tests for the isolated demo mode where:
    - Timer does NOT count down (demo runs forever)
    - Tanks are invulnerable (no HP changes)
    - Status shows "DEMO" instead of "RUNNING"
    - Health bars stay at 100%
    - Score doesn't change
    """

    def test_timer_frozen_in_demo_mode(self, page: Page):
        """Timer should NOT count down during demo mode."""
        page.goto(CLIENT_URL)
        start_demo_mode()
        page.wait_for_timeout(2000)

        state1 = get_game_state()
        time1 = state1.get("timeRemaining", 180)

        time.sleep(5)

        state2 = get_game_state()
        time2 = state2.get("timeRemaining", 180)

        assert abs(time1 - time2) < 1, \
            f"Timer should be frozen in demo mode, but changed from {time1} to {time2}"

    def test_tanks_invulnerable_in_demo_mode(self):
        """Tanks should NOT take damage in demo mode."""
        start_demo_mode()
        time.sleep(2)

        state1 = get_game_state()
        tank1_hp = state1["tanks"][0]["hp"]
        tank2_hp = state1["tanks"][1]["hp"]

        time.sleep(10)

        state2 = get_game_state()
        tank1_hp_after = state2["tanks"][0]["hp"]
        tank2_hp_after = state2["tanks"][1]["hp"]

        assert tank1_hp == tank1_hp_after, \
            f"Tank1 should be invulnerable, but HP changed from {tank1_hp} to {tank1_hp_after}"
        assert tank2_hp == tank2_hp_after, \
            f"Tank2 should be invulnerable, but HP changed from {tank2_hp} to {tank2_hp_after}"

    def test_status_shows_demo(self, page: Page):
        """Status should show 'DEMO' instead of 'RUNNING' in demo mode."""
        page.goto(CLIENT_URL)
        start_demo_mode()
        page.wait_for_timeout(2000)

        status_el = page.locator("#game-status")
        status_text = status_el.text_content()

        assert status_text == "DEMO", \
            f"Status should show 'DEMO' but shows '{status_text}'"

    def test_health_bars_stay_full(self, page: Page):
        """Health bars should stay at 100% in demo mode."""
        page.goto(CLIENT_URL)
        start_demo_mode()
        page.wait_for_timeout(2000)

        health1 = page.locator("#health1")
        health2 = page.locator("#health2")

        width1 = health1.evaluate("el => el.style.width")
        width2 = health2.evaluate("el => el.style.width")

        assert width1 == "100%", f"Health1 should be 100% but is {width1}"
        assert width2 == "100%", f"Health2 should be 100% but is {width2}"

        page.wait_for_timeout(5000)

        width1_after = health1.evaluate("el => el.style.width")
        width2_after = health2.evaluate("el => el.style.width")

        assert width1_after == "100%", f"Health1 should still be 100% but is {width1_after}"
        assert width2_after == "100%", f"Health2 should still be 100% but is {width2_after}"

    def test_score_stays_zero(self, page: Page):
        """Score should stay at 0-0 in demo mode."""
        page.goto(CLIENT_URL)
        start_demo_mode()
        page.wait_for_timeout(2000)

        score1 = page.locator("#score1")
        score2 = page.locator("#score2")

        assert score1.text_content() == "0", "Score1 should be 0"
        assert score2.text_content() == "0", "Score2 should be 0"

        page.wait_for_timeout(10000)

        assert score1.text_content() == "0", "Score1 should still be 0"
        assert score2.text_content() == "0", "Score2 should still be 0"

    def test_hp_text_shows_100(self, page: Page):
        """HP text should always show '100 HP' in demo mode."""
        page.goto(CLIENT_URL)
        start_demo_mode()
        page.wait_for_timeout(2000)

        hp1_text = page.locator("#hp1")
        hp2_text = page.locator("#hp2")

        assert "100" in hp1_text.text_content(), f"HP1 should show 100"
        assert "100" in hp2_text.text_content(), f"HP2 should show 100"

        page.wait_for_timeout(5000)

        assert "100" in hp1_text.text_content(), f"HP1 should still show 100"
        assert "100" in hp2_text.text_content(), f"HP2 should still show 100"

    def test_demo_runs_indefinitely(self):
        """Demo mode should run indefinitely (no game end)."""
        start_demo_mode()

        time.sleep(10)

        state = get_game_state()

        assert state.get("status") == "running", \
            f"Demo should still be running, but status is {state.get('status')}"
        assert state.get("demoMode") is True, "Should still be in demo mode"


# ============================================================================
# Main Entry Point
# ============================================================================

if __name__ == "__main__":
    pytest.main([__file__, "-v", "-x"])
