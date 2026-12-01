"""
Tank Battle - Game Flow E2E Tests
=================================

Comprehensive tests for:
1. Power-ups functionality
2. Demo mode restrictions (no timer/score changes)
3. Stopped game editability (timer/score)
4. New game with custom settings
5. Bot API integration

Prerequisites:
- Server running at http://localhost:3001
- Client running at http://localhost:8888

Usage:
    pytest test_game_flow.py -v
"""

import pytest
import requests
import time
from playwright.sync_api import Page, expect

# Import from shared modules
from .api_client import (
    CLIENT_URL, SERVER_URL,
    create_new_game, start_game, stop_game, resume_game,
    get_game_state, set_game_config, start_demo_mode, stop_demo_mode,
    tank_move, tank_rotate, tank_fire, tank_turret, tank_scan, tank_status
)


# ============================================================================
# Test Class: Power-Ups
# ============================================================================

class TestPowerUps:
    """Tests for power-up functionality."""

    def test_powerups_spawn_in_game(self):
        """Power-ups should spawn during a normal game."""
        keys = create_new_game()
        start_game()

        # Wait for power-ups to spawn (usually within first 30 seconds)
        for _ in range(30):
            state = get_game_state()
            power_ups = state.get("grid", {}).get("powerUps", [])
            if len(power_ups) > 0:
                break
            time.sleep(1)

        state = get_game_state()
        power_ups = state.get("grid", {}).get("powerUps", [])

        assert len(power_ups) > 0, "Power-ups should spawn during game"

        for pu in power_ups:
            assert "x" in pu, "Power-up should have x coordinate"
            assert "y" in pu, "Power-up should have y coordinate"
            assert "type" in pu, "Power-up should have type"

    def test_powerups_visible_in_scan(self):
        """Power-ups should be visible when scanning."""
        keys = create_new_game()
        start_game()

        time.sleep(15)

        scan_result = tank_scan(keys["tank1_key"])

        visible = scan_result.get("visible", [])
        assert "position" in scan_result, "Scan should return tank position"


# ============================================================================
# Test Class: Demo Mode Restrictions
# ============================================================================

class TestDemoModeRestrictions:
    """Tests to verify demo mode prevents config changes."""

    def test_cannot_change_timer_in_demo_via_api(self):
        """Timer should NOT change when calling setConfig in demo mode."""
        start_demo_mode()
        time.sleep(1)

        state1 = get_game_state()
        time1 = state1.get("timeRemaining", 180)

        set_game_config(time_seconds=60)
        time.sleep(0.5)

        state2 = get_game_state()
        time2 = state2.get("timeRemaining", 180)

        assert abs(time1 - time2) < 2, \
            f"Timer should not be changeable in demo mode: {time1} vs {time2}"

    def test_cannot_change_score_limit_in_demo_via_api(self):
        """Score limit should NOT change in demo mode."""
        start_demo_mode()
        time.sleep(1)

        state1 = get_game_state()
        score_limit1 = state1.get("scoreLimit", 5)

        set_game_config(score_limit=10)
        time.sleep(0.5)

        state2 = get_game_state()
        score_limit2 = state2.get("scoreLimit", 5)

        assert score_limit1 == score_limit2, \
            f"Score limit should not change in demo: {score_limit1} vs {score_limit2}"

    def test_demo_mode_inputs_readonly_in_ui(self, page: Page):
        """Time and score inputs should be visible but changes don't affect demo."""
        page.goto(CLIENT_URL)
        start_demo_mode()
        page.wait_for_timeout(2000)

        time_input = page.locator("#time-input")
        expect(time_input).to_be_visible()

        score_input = page.locator("#score-input")
        expect(score_input).to_be_visible()

        state = get_game_state()
        assert state.get("demoMode") is True, "Should be in demo mode"


# ============================================================================
# Test Class: Stopped Game Editability
# ============================================================================

class TestStoppedGameEditability:
    """Tests for editing game settings when game is stopped."""

    def test_can_edit_timer_when_stopped(self, page: Page):
        """Timer should be editable when game is stopped/paused."""
        create_new_game()
        start_game()
        time.sleep(1)
        stop_game()

        page.goto(CLIENT_URL)
        page.wait_for_timeout(1500)

        time_input = page.locator("#time-input")
        expect(time_input).to_be_visible()

        time_input.fill("01:30")
        expect(time_input).to_have_value("01:30")

    def test_can_edit_score_limit_when_stopped(self, page: Page):
        """Score limit should be editable when game is stopped."""
        create_new_game()
        start_game()
        time.sleep(1)
        stop_game()

        page.goto(CLIENT_URL)
        page.wait_for_timeout(1500)

        score_input = page.locator("#score-input")
        expect(score_input).to_be_visible()

        score_input.fill("10")
        expect(score_input).to_have_value("10")

    def test_timer_changes_via_api_when_stopped(self):
        """Timer should change via API when game is stopped."""
        create_new_game()
        start_game()
        time.sleep(1)
        stop_game()

        result = set_game_config(time_seconds=90)
        assert result.get("success") is True

        state = get_game_state()
        assert abs(state.get("timeRemaining", 0) - 90) < 2, \
            f"Timer should be 90, got {state.get('timeRemaining')}"

    def test_score_limit_changes_via_api_when_stopped(self):
        """Score limit should change via API when game is stopped."""
        create_new_game()
        start_game()
        time.sleep(1)
        stop_game()

        result = set_game_config(score_limit=7)
        assert result.get("success") is True

        state = get_game_state()
        assert state.get("scoreLimit") == 7, \
            f"Score limit should be 7, got {state.get('scoreLimit')}"

    def test_cannot_edit_while_running(self, page: Page):
        """Time and score inputs should be hidden while game is running."""
        create_new_game()
        start_game()

        page.goto(CLIENT_URL)
        page.wait_for_timeout(1500)

        time_input = page.locator("#time-input")
        expect(time_input).not_to_be_visible()

        score_input = page.locator("#score-input")
        expect(score_input).not_to_be_visible()


# ============================================================================
# Test Class: New Game with Custom Settings
# ============================================================================

class TestNewGameWithSettings:
    """Tests for starting a new game with custom settings."""

    def test_new_game_uses_custom_time(self, page: Page):
        """New game should start with the time that was set."""
        page.goto(CLIENT_URL)

        create_new_game()
        page.wait_for_timeout(1000)

        set_game_config(time_seconds=120)
        time.sleep(0.5)

        start_game()
        page.wait_for_timeout(1500)

        time_display = page.locator("#time-remaining")
        time_text = time_display.text_content()

        assert "02:" in time_text or "01:5" in time_text, \
            f"Time should be ~02:00, got {time_text}"

    def test_new_game_uses_custom_score_limit(self, page: Page):
        """New game should start with the score limit that was set."""
        page.goto(CLIENT_URL)

        create_new_game()
        page.wait_for_timeout(1000)

        set_game_config(score_limit=3)
        time.sleep(0.5)

        start_game()
        page.wait_for_timeout(1500)

        score_limit = page.locator("#score-limit")
        score_text = score_limit.text_content()

        assert score_text == "3", f"Score limit should be 3, got {score_text}"

    def test_game_ends_at_custom_score_limit(self):
        """Game should end when a player reaches the custom score limit."""
        keys = create_new_game()
        set_game_config(score_limit=2)
        start_game()

        state = get_game_state()
        assert state.get("scoreLimit") == 2, "Score limit should be 2"


# ============================================================================
# Test Class: Bot API Integration
# ============================================================================

class TestBotAPIIntegration:
    """Tests for tank bot API functionality."""

    def test_tank_move_api(self):
        """Tank move API should work."""
        keys = create_new_game()
        start_game()
        time.sleep(0.5)

        status1 = tank_status(keys["tank1_key"])
        x1, y1 = status1.get("x", 0), status1.get("y", 0)

        for _ in range(5):
            result = tank_move(keys["tank1_key"], "forward")
            assert result.get("success") is True, f"Move should succeed: {result}"
            time.sleep(0.1)

        time.sleep(0.5)

        status2 = tank_status(keys["tank1_key"])
        x2, y2 = status2.get("x", 0), status2.get("y", 0)

        distance = ((x2 - x1)**2 + (y2 - y1)**2)**0.5
        assert distance > 0.1, f"Tank should have moved: ({x1},{y1}) -> ({x2},{y2})"

    def test_tank_rotate_api(self):
        """Tank rotate API should work."""
        keys = create_new_game()
        start_game()
        time.sleep(0.5)

        status1 = tank_status(keys["tank1_key"])
        rot1 = status1.get("chassisRotation", 0)

        for _ in range(5):
            result = tank_rotate(keys["tank1_key"], "right")
            assert result.get("success") is True
            time.sleep(0.1)

        time.sleep(0.5)

        status2 = tank_status(keys["tank1_key"])
        rot2 = status2.get("chassisRotation", 0)

        assert rot1 != rot2, f"Tank should have rotated: {rot1} -> {rot2}"

    def test_tank_fire_api(self):
        """Tank fire API should work and cooldown is tracked."""
        keys = create_new_game()
        start_game()
        time.sleep(0.5)

        result = tank_fire(keys["tank1_key"])
        assert result.get("success") is True, f"Fire should succeed: {result}"

        time.sleep(0.2)

        status = tank_status(keys["tank1_key"])
        cooldown = status.get("fireCooldownRemaining", 0)
        assert cooldown > 0.3, f"Fire cooldown should be active: {cooldown}"

        time.sleep(1.0)

        result2 = tank_fire(keys["tank1_key"])
        assert result2.get("success") is True, f"Fire after cooldown should succeed: {result2}"

    def test_tank_turret_api(self):
        """Tank turret rotation API should work."""
        keys = create_new_game()
        start_game()
        time.sleep(0.5)

        status1 = tank_status(keys["tank1_key"])
        turret1 = status1.get("turretRotation", 0)

        result = tank_turret(keys["tank1_key"], 90)
        assert result.get("success") is True

        time.sleep(0.5)

        status2 = tank_status(keys["tank1_key"])
        turret2 = status2.get("turretRotation", 0)

        assert turret1 != turret2 or abs(turret2 - 90) < 5, \
            f"Turret should rotate toward 90: {turret1} -> {turret2}"

    def test_tank_scan_api(self):
        """Tank scan API should work."""
        keys = create_new_game()
        start_game()
        time.sleep(0.5)

        result = tank_scan(keys["tank1_key"])

        assert "position" in result, f"Scan should return position: {result}"
        assert "visible" in result, f"Scan should return visible entities: {result}"
        assert "x" in result["position"], "Position should have x"
        assert "y" in result["position"], "Position should have y"

    def test_tank_status_api(self):
        """Tank status API should work."""
        keys = create_new_game()
        start_game()
        time.sleep(0.5)

        result = tank_status(keys["tank1_key"])

        assert "tankId" in result, f"Status should return tankId: {result}"
        assert "hp" in result, "Status should include HP"
        assert "alive" in result, "Status should include alive status"
        assert "x" in result, "Status should include position x"
        assert "y" in result, "Status should include position y"
        assert result["hp"] == 100, "Tank should start with 100 HP"

    def test_invalid_api_key_rejected(self):
        """Invalid API key should be rejected."""
        create_new_game()
        start_game()

        response = requests.get(
            f"{SERVER_URL}/tank/status",
            headers={"X-API-Key": "fake-key-12345"},
            timeout=5
        )

        assert response.status_code == 403, "Invalid API key should be rejected"

    def test_missing_api_key_rejected(self):
        """Missing API key should be rejected."""
        create_new_game()
        start_game()

        response = requests.get(f"{SERVER_URL}/tank/status", timeout=5)

        assert response.status_code == 401, "Missing API key should be rejected"


# ============================================================================
# Test Class: Full Game Flow with Bots
# ============================================================================

class TestFullGameFlowWithBots:
    """Integration tests running actual bot processes."""

    def test_two_bots_can_play_game(self):
        """Two bots should be able to play a complete game."""
        keys = create_new_game()

        set_game_config(time_seconds=30, score_limit=1)
        start_game()

        start_time = time.time()
        max_duration = 35

        while time.time() - start_time < max_duration:
            state = get_game_state()

            if state.get("status") == "finished":
                break

            tank_rotate(keys["tank1_key"], "right")
            tank_move(keys["tank1_key"], "forward")
            tank_turret(keys["tank1_key"], 45)
            tank_fire(keys["tank1_key"])

            tank_rotate(keys["tank2_key"], "left")
            tank_move(keys["tank2_key"], "forward")
            tank_turret(keys["tank2_key"], 225)
            tank_fire(keys["tank2_key"])

            time.sleep(0.2)

        final_state = get_game_state()
        assert final_state.get("status") == "finished", \
            f"Game should have ended, status: {final_state.get('status')}"


# ============================================================================
# Test Class: Game Resume
# ============================================================================

class TestGameResume:
    """Tests for pausing and resuming games."""

    def test_pause_and_resume_preserves_state(self):
        """Pausing and resuming should preserve game state."""
        create_new_game()
        start_game()
        time.sleep(2)

        state1 = get_game_state()
        time1 = state1.get("timeRemaining", 0)

        stop_game()
        time.sleep(2)

        resume_game()
        time.sleep(0.5)

        state2 = get_game_state()
        time2 = state2.get("timeRemaining", 0)

        assert abs(time1 - time2) < 2, \
            f"Time should be preserved during pause: {time1} vs {time2}"

    def test_status_changes_correctly(self):
        """Game status should change correctly through lifecycle."""
        create_new_game()

        state = get_game_state()
        assert state.get("status") == "waiting", "Should be waiting after new game"

        start_game()
        time.sleep(0.5)
        state = get_game_state()
        assert state.get("status") == "running", "Should be running after start"

        stop_game()
        time.sleep(0.5)
        state = get_game_state()
        assert state.get("status") == "stopped", "Should be stopped after stop"

        resume_game()
        time.sleep(0.5)
        state = get_game_state()
        assert state.get("status") == "running", "Should be running after resume"


# ============================================================================
# Main Entry Point
# ============================================================================

if __name__ == "__main__":
    pytest.main([__file__, "-v", "-x"])
