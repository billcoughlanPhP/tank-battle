"""
Tank Battle - API Client
========================

Reusable API client for test automation.
Encapsulates all HTTP calls to the game server.
"""

import os
import requests
import time
from typing import Optional, Dict, Any
from dataclasses import dataclass


# ============================================================================
# Configuration
# ============================================================================

SERVER_URL = "http://localhost:3001"
CLIENT_URL = "http://localhost:8888"
DEFAULT_TIMEOUT = 5  # seconds


# ============================================================================
# Data Classes
# ============================================================================

@dataclass
class GameKeys:
    """Container for game API keys."""
    tank1_key: str
    tank2_key: str


# ============================================================================
# Game API Client
# ============================================================================

class GameClient:
    """Client for game management API endpoints."""

    def __init__(self, base_url: str = SERVER_URL, timeout: int = DEFAULT_TIMEOUT):
        self.base_url = base_url
        self.timeout = timeout

    def _post(self, endpoint: str, json: Optional[Dict] = None,
              headers: Optional[Dict[str, str]] = None) -> Dict[str, Any]:
        """Make a POST request."""
        response = requests.post(
            f"{self.base_url}{endpoint}",
            json=json,
            headers=headers,
            timeout=self.timeout
        )
        return response.json()

    def _get(self, endpoint: str) -> Dict[str, Any]:
        """Make a GET request."""
        response = requests.get(
            f"{self.base_url}{endpoint}",
            timeout=self.timeout
        )
        return response.json()

    def _organizer_post(self, endpoint: str) -> Dict[str, Any]:
        token = os.environ["TANK_BATTLE_ADMIN_TOKEN"]
        return self._post(endpoint, headers={"Authorization": f"Bearer {token}"})

    def new_game(self) -> GameKeys:
        """Create a new game and return API keys."""
        data = self._organizer_post("/game/new")
        assert data.get("success") is True, f"Failed to create new game: {data}"
        for player in data["players"]:
            registration = self._post("/game/register", json={"name": player["name"]},
                                      headers={"X-API-Key": player["apiKey"]})
            assert registration.get("success") is True, f"Registration failed: {registration}"
        return GameKeys(
            tank1_key=data["tank1"]["apiKey"],
            tank2_key=data["tank2"]["apiKey"]
        )

    def start(self) -> Dict[str, Any]:
        """Start the game."""
        return self._organizer_post("/game/start")

    def stop(self) -> Dict[str, Any]:
        """Stop/pause the game."""
        return self._post("/game/stop")

    def resume(self) -> Dict[str, Any]:
        """Resume a paused game."""
        return self._organizer_post("/game/resume")

    def get_state(self) -> Dict[str, Any]:
        """Get current game state."""
        return self._get("/game/state")

    def set_config(self, time_seconds: Optional[int] = None,
                   score_limit: Optional[int] = None) -> Dict[str, Any]:
        """Set game configuration."""
        config = {}
        if time_seconds is not None:
            config["time"] = time_seconds
        if score_limit is not None:
            config["scoreLimit"] = score_limit
        return self._post("/game/setConfig", json=config)

    def start_demo(self) -> Dict[str, Any]:
        """Start demo mode."""
        result = self._organizer_post("/game/demo/start")
        time.sleep(1)  # Wait for WebSocket update
        return result

    def stop_demo(self) -> Dict[str, Any]:
        """Stop demo mode."""
        return self._post("/game/demo/stop")


# ============================================================================
# Tank API Client
# ============================================================================

class TankClient:
    """Client for tank control API endpoints."""

    def __init__(self, api_key: str, base_url: str = SERVER_URL,
                 timeout: int = DEFAULT_TIMEOUT):
        self.api_key = api_key
        self.base_url = base_url
        self.timeout = timeout
        self.headers = {"X-API-Key": api_key}

    def _post(self, endpoint: str, json: Optional[Dict] = None) -> Dict[str, Any]:
        """Make a POST request with API key."""
        response = requests.post(
            f"{self.base_url}{endpoint}",
            json=json,
            headers=self.headers,
            timeout=self.timeout
        )
        return response.json()

    def _get(self, endpoint: str) -> Dict[str, Any]:
        """Make a GET request with API key."""
        response = requests.get(
            f"{self.base_url}{endpoint}",
            headers=self.headers,
            timeout=self.timeout
        )
        return response.json()

    def move(self, direction: str) -> Dict[str, Any]:
        """Move the tank."""
        return self._post("/tank/move", json={"direction": direction})

    def rotate(self, direction: str) -> Dict[str, Any]:
        """Rotate tank chassis."""
        return self._post("/tank/rotate", json={"direction": direction})

    def fire(self) -> Dict[str, Any]:
        """Fire the cannon."""
        return self._post("/tank/fire")

    def turret(self, angle: float) -> Dict[str, Any]:
        """Rotate the turret."""
        return self._post("/tank/turret", json={"angle": angle})

    def scan(self) -> Dict[str, Any]:
        """Scan surroundings."""
        return self._get("/tank/scan")

    def status(self) -> Dict[str, Any]:
        """Get tank status."""
        return self._get("/tank/status")


# ============================================================================
# Factory Functions
# ============================================================================

def create_game_client() -> GameClient:
    """Create a new game client instance."""
    return GameClient()


def create_tank_client(api_key: str) -> TankClient:
    """Create a new tank client instance."""
    return TankClient(api_key)


# ============================================================================
# Convenience Functions (for backward compatibility)
# ============================================================================

_default_client = None

def _get_default_client() -> GameClient:
    """Get or create default game client."""
    global _default_client
    if _default_client is None:
        _default_client = GameClient()
    return _default_client


def create_new_game() -> Dict[str, str]:
    """Create a new game (backward compatible)."""
    client = _get_default_client()
    keys = client.new_game()
    return {"tank1_key": keys.tank1_key, "tank2_key": keys.tank2_key}


def start_game() -> Dict[str, Any]:
    """Start the game (backward compatible)."""
    return _get_default_client().start()


def stop_game() -> Dict[str, Any]:
    """Stop the game (backward compatible)."""
    return _get_default_client().stop()


def resume_game() -> Dict[str, Any]:
    """Resume the game (backward compatible)."""
    return _get_default_client().resume()


def get_game_state() -> Dict[str, Any]:
    """Get game state (backward compatible)."""
    return _get_default_client().get_state()


def set_game_config(time_seconds: Optional[int] = None,
                    score_limit: Optional[int] = None) -> Dict[str, Any]:
    """Set game config (backward compatible)."""
    return _get_default_client().set_config(time_seconds, score_limit)


def start_demo_mode() -> Dict[str, Any]:
    """Start demo mode (backward compatible)."""
    return _get_default_client().start_demo()


def stop_demo_mode() -> Dict[str, Any]:
    """Stop demo mode (backward compatible)."""
    return _get_default_client().stop_demo()


def tank_move(api_key: str, direction: str) -> Dict[str, Any]:
    """Move tank (backward compatible)."""
    return TankClient(api_key).move(direction)


def tank_rotate(api_key: str, direction: str) -> Dict[str, Any]:
    """Rotate tank (backward compatible)."""
    return TankClient(api_key).rotate(direction)


def tank_fire(api_key: str) -> Dict[str, Any]:
    """Fire tank (backward compatible)."""
    return TankClient(api_key).fire()


def tank_turret(api_key: str, angle: float) -> Dict[str, Any]:
    """Rotate turret (backward compatible)."""
    return TankClient(api_key).turret(angle)


def tank_scan(api_key: str) -> Dict[str, Any]:
    """Scan (backward compatible)."""
    return TankClient(api_key).scan()


def tank_status(api_key: str) -> Dict[str, Any]:
    """Get status (backward compatible)."""
    return TankClient(api_key).status()
