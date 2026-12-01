"""
Tank Battle - Pytest Configuration
===================================

Shared fixtures for all tests.
"""

import pytest
import requests
import time
from playwright.sync_api import sync_playwright

# ============================================================================
# Configuration (duplicated here for pytest discovery)
# ============================================================================

SERVER_URL = "http://localhost:3001"
CLIENT_URL = "http://localhost:8888"
WAIT_SHORT = 0.3


# ============================================================================
# Browser Fixtures
# ============================================================================

@pytest.fixture(scope="session")
def browser_context():
    """Create a browser context for all tests in a session."""
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True, slow_mo=50)
        context = browser.new_context(viewport={"width": 1280, "height": 900})
        yield context
        context.close()
        browser.close()


@pytest.fixture
def page(browser_context):
    """Create a fresh page for each test."""
    page = browser_context.new_page()
    yield page
    page.close()


# ============================================================================
# Game State Fixtures
# ============================================================================

@pytest.fixture(autouse=True)
def reset_game_state():
    """Reset game state before and after each test."""
    _cleanup_game_state()
    yield
    _cleanup_game_state()


def _cleanup_game_state():
    """Helper to clean up game state."""
    try:
        requests.post(f"{SERVER_URL}/game/demo/stop", timeout=5)
        time.sleep(WAIT_SHORT)
    except Exception:
        pass
