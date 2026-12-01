#!/usr/bin/env python3
"""
Smart Tank Bot - Advanced AI with Strategic Navigation

Features:
- Waypoint-based navigation (covers the whole map systematically)
- Stuck detection with smart recovery
- Tactical combat (kiting, flanking)
- Priority-based targeting (low HP enemies first)
- Power-up hunting when safe

Usage:
    python smart_bot.py <api_key> [server_url] [name]
"""

import requests
import time
import math
import sys
import random
from typing import Optional, Dict, Any, List, Tuple
from collections import deque

GRID_SIZE = 30


class SmartTankBot:
    """Advanced tank bot with strategic navigation and combat."""

    def __init__(self, api_key: str, server_url: str = "http://localhost:3001"):
        self.api_key = api_key
        self.server_url = server_url.rstrip('/')
        self.headers = {"X-API-Key": api_key}

        # Navigation
        self.waypoints = self._generate_patrol_waypoints()
        self.current_waypoint_index = 0
        self.position_history: deque = deque(maxlen=15)
        self.stuck_counter = 0

        # Combat state
        self.last_enemy_pos: Optional[Dict] = None
        self.kite_direction = 1  # 1 = strafe right, -1 = strafe left
        self.evasion_mode = False
        self.evasion_start = 0

    def _generate_patrol_waypoints(self) -> List[Dict[str, float]]:
        """Generate waypoints that cover the map in a zigzag pattern."""
        waypoints = []
        margin = 5

        # Zigzag pattern covering the map
        rows = [margin, GRID_SIZE/3, GRID_SIZE*2/3, GRID_SIZE - margin]
        direction = 1

        for row in rows:
            if direction == 1:
                waypoints.append({"x": margin, "y": row})
                waypoints.append({"x": GRID_SIZE - margin, "y": row})
            else:
                waypoints.append({"x": GRID_SIZE - margin, "y": row})
                waypoints.append({"x": margin, "y": row})
            direction *= -1

        # Add center point
        waypoints.append({"x": GRID_SIZE/2, "y": GRID_SIZE/2})

        return waypoints

    def _post(self, endpoint: str, data: Dict = None) -> Dict[str, Any]:
        try:
            resp = requests.post(
                f"{self.server_url}/tank/{endpoint}",
                json=data or {},
                headers=self.headers,
                timeout=2
            )
            return resp.json()
        except Exception as e:
            return {"success": False, "error": str(e)}

    def _get(self, endpoint: str) -> Dict[str, Any]:
        try:
            resp = requests.get(
                f"{self.server_url}/tank/{endpoint}",
                headers=self.headers,
                timeout=2
            )
            return resp.json()
        except Exception as e:
            return {"success": False, "error": str(e)}

    def scan(self) -> Optional[Dict]:
        result = self._get("scan")
        if "position" in result:
            return {"success": True, **result}
        return None

    def get_status(self) -> Optional[Dict]:
        result = self._get("status")
        if "tankId" in result:
            return result
        return None

    def move(self, direction: str) -> bool:
        return self._post("move", {"direction": direction}).get("success", False)

    def rotate_chassis(self, direction: str) -> bool:
        return self._post("rotate", {"direction": direction}).get("success", False)

    def aim_turret(self, angle: float) -> bool:
        return self._post("turret", {"angle": angle}).get("success", False)

    def fire(self) -> bool:
        return self._post("fire").get("success", False)

    def calculate_angle(self, x1: float, y1: float, x2: float, y2: float) -> float:
        """Calculate angle from (x1,y1) to (x2,y2). 0=North, clockwise."""
        dx = x2 - x1
        dy = y2 - y1
        angle_rad = math.atan2(dx, -dy)
        return (math.degrees(angle_rad) + 360) % 360

    def angle_diff(self, a1: float, a2: float) -> float:
        """Shortest angle difference (-180 to 180)."""
        return (a2 - a1 + 180) % 360 - 180

    def distance(self, x1: float, y1: float, x2: float, y2: float) -> float:
        return math.sqrt((x2-x1)**2 + (y2-y1)**2)

    def is_stuck(self, pos: Dict) -> bool:
        """Detect if tank is stuck."""
        self.position_history.append((pos["x"], pos["y"]))

        if len(self.position_history) < 8:
            return False

        positions = list(self.position_history)
        total_movement = sum(
            self.distance(positions[i][0], positions[i][1],
                         positions[i+1][0], positions[i+1][1])
            for i in range(len(positions)-1)
        )

        # If total movement over 8 ticks is less than 2 cells, we're stuck
        return total_movement < 2.0

    def is_near_edge(self, x: float, y: float, margin: float = 2.5) -> Tuple[bool, str]:
        """Check if near grid edge and which one."""
        if y < margin:
            return True, "north"
        if y > GRID_SIZE - margin:
            return True, "south"
        if x < margin:
            return True, "west"
        if x > GRID_SIZE - margin:
            return True, "east"
        return False, ""

    def get_current_waypoint(self) -> Dict[str, float]:
        """Get current patrol waypoint."""
        return self.waypoints[self.current_waypoint_index % len(self.waypoints)]

    def advance_waypoint(self):
        """Move to next waypoint."""
        self.current_waypoint_index = (self.current_waypoint_index + 1) % len(self.waypoints)

    def rotate_towards(self, chassis_angle: float, target_angle: float) -> bool:
        """Rotate towards target. Returns True if aligned."""
        diff = self.angle_diff(chassis_angle, target_angle)

        if abs(diff) < 20:
            return True

        if diff > 0:
            self.rotate_chassis("right")
        else:
            self.rotate_chassis("left")
        return False

    def predict_position(self, entity: Dict, ticks_ahead: float = 3) -> Dict[str, float]:
        """Predict where an entity will be (simple linear prediction)."""
        # If we have last position, calculate velocity
        if self.last_enemy_pos and entity.get("id") == self.last_enemy_pos.get("id"):
            vx = entity["x"] - self.last_enemy_pos["x"]
            vy = entity["y"] - self.last_enemy_pos["y"]
            return {
                "x": entity["x"] + vx * ticks_ahead,
                "y": entity["y"] + vy * ticks_ahead
            }
        return {"x": entity["x"], "y": entity["y"]}


def find_best_target(position: Dict, entities: List[Dict]) -> Optional[Dict]:
    """Find best target based on distance and priority."""
    my_x, my_y = position["x"], position["y"]
    tanks = []

    for entity in entities:
        if entity["type"] != "tank":
            continue
        dx = entity["x"] - my_x
        dy = entity["y"] - my_y
        dist = math.sqrt(dx*dx + dy*dy)

        tank = entity.copy()
        tank["distance"] = dist
        # Priority score: closer is better, low HP is better
        hp = entity.get("data", {}).get("hp", 100)
        tank["score"] = dist + (hp / 10)  # Lower score = better target
        tanks.append(tank)

    if not tanks:
        return None

    return min(tanks, key=lambda t: t["score"])


def find_closest_powerup(position: Dict, entities: List[Dict]) -> Optional[Dict]:
    my_x, my_y = position["x"], position["y"]
    closest = None
    min_dist = float("inf")

    for entity in entities:
        if entity["type"] != "powerup":
            continue
        dx = entity["x"] - my_x
        dy = entity["y"] - my_y
        dist = math.sqrt(dx*dx + dy*dy)
        if dist < min_dist:
            min_dist = dist
            closest = entity.copy()
            closest["distance"] = dist

    return closest


def main():
    if len(sys.argv) < 2:
        print(__doc__)
        sys.exit(1)

    api_key = sys.argv[1]
    server_url = sys.argv[2] if len(sys.argv) > 2 else "http://localhost:3001"

    print(f"Smart Tank Bot starting...")
    print(f"Server: {server_url}")

    bot = SmartTankBot(api_key, server_url)
    name = sys.argv[3] if len(sys.argv) > 3 else "Smart Bot"
    try:
        state = requests.get(f"{bot.server_url}/game/state", timeout=5)
        state.raise_for_status()
        if state.json().get("gameId"):
            registration = requests.post(f"{bot.server_url}/game/register",
                                         headers=bot.headers, json={"name": name}, timeout=5)
            if not registration.ok:
                print(f"Registration failed: {registration.json().get('error')}")
                sys.exit(1)
    except requests.RequestException as error:
        print(f"Registration failed: {error}")
        sys.exit(1)

    last_fire_time = 0
    fire_cooldown = 0.3
    strafe_timer = 0

    print("\nAdvanced Battle Mode! Press Ctrl+C to stop.\n")

    while True:
        try:
            # 1. GET STATE
            scan_result = bot.scan()
            if not scan_result:
                print("Tank dead - waiting for respawn...")
                time.sleep(1)
                continue

            my_pos = scan_result["position"]
            visible = scan_result.get("visible", [])

            status = bot.get_status()
            chassis_angle = status.get("chassisRotation", 0) if status else 0
            my_hp = status.get("hp", 100) if status else 100

            # 2. STUCK DETECTION
            if bot.is_stuck(my_pos):
                bot.stuck_counter += 1
                if bot.stuck_counter > 2:
                    print("STUCK! Emergency maneuver...")
                    # Reverse and turn randomly
                    bot.move("backward")
                    time.sleep(0.15)
                    for _ in range(3):
                        bot.rotate_chassis(random.choice(["left", "right"]))
                        time.sleep(0.05)
                    bot.advance_waypoint()  # Skip to next waypoint
                    bot.stuck_counter = 0
                    bot.position_history.clear()
                    continue
            else:
                bot.stuck_counter = 0

            # 3. FIND TARGETS
            enemy = find_best_target(my_pos, visible)
            powerup = find_closest_powerup(my_pos, visible)

            current_time = time.time()

            # 4. COMBAT MODE
            if enemy:
                # Calculate aim with prediction
                predicted = bot.predict_position(enemy)
                target_angle = bot.calculate_angle(my_pos["x"], my_pos["y"],
                                                   predicted["x"], predicted["y"])
                bot.aim_turret(target_angle)

                # FIRE!
                if current_time - last_fire_time > fire_cooldown:
                    if bot.fire():
                        print(f"FIRE! Target at dist={enemy['distance']:.1f}")
                        last_fire_time = current_time

                # Store enemy position for prediction
                bot.last_enemy_pos = enemy.copy()

                # MOVEMENT: Kiting behavior
                if enemy["distance"] > 8:
                    # Too far - approach
                    if bot.rotate_towards(chassis_angle, target_angle):
                        bot.move("forward")
                elif enemy["distance"] < 4:
                    # Too close - back off
                    bot.move("backward")
                else:
                    # Good range - circle strafe
                    strafe_timer += 1
                    if strafe_timer > 15:
                        bot.kite_direction *= -1
                        strafe_timer = 0

                    # Strafe perpendicular to enemy
                    strafe_angle = (target_angle + 90 * bot.kite_direction) % 360
                    if bot.rotate_towards(chassis_angle, strafe_angle):
                        bot.move("forward")

                # Low HP? Be more evasive
                if my_hp < 40:
                    if random.random() < 0.3:
                        bot.rotate_chassis(random.choice(["left", "right"]))

            # 5. POWERUP MODE
            elif powerup and powerup["distance"] < 10:
                target_angle = bot.calculate_angle(my_pos["x"], my_pos["y"],
                                                   powerup["x"], powerup["y"])
                bot.aim_turret(target_angle)

                if bot.rotate_towards(chassis_angle, target_angle):
                    bot.move("forward")

                ptype = powerup.get("data", {}).get("type", "?")
                print(f"Hunting {ptype} powerup at dist={powerup['distance']:.1f}")

            # 6. PATROL MODE
            else:
                waypoint = bot.get_current_waypoint()
                dist_to_wp = bot.distance(my_pos["x"], my_pos["y"],
                                          waypoint["x"], waypoint["y"])

                # Reached waypoint?
                if dist_to_wp < 3:
                    bot.advance_waypoint()
                    waypoint = bot.get_current_waypoint()
                    print(f"Waypoint reached! Next: ({waypoint['x']:.0f}, {waypoint['y']:.0f})")

                # Check edge avoidance
                near_edge, edge = bot.is_near_edge(my_pos["x"], my_pos["y"])
                if near_edge:
                    # Turn away from edge
                    center_angle = bot.calculate_angle(my_pos["x"], my_pos["y"],
                                                       GRID_SIZE/2, GRID_SIZE/2)
                    if bot.rotate_towards(chassis_angle, center_angle):
                        bot.move("forward")
                else:
                    # Navigate to waypoint
                    target_angle = bot.calculate_angle(my_pos["x"], my_pos["y"],
                                                       waypoint["x"], waypoint["y"])
                    # Sweep turret while patrolling
                    sweep = math.sin(current_time * 2) * 45
                    bot.aim_turret((chassis_angle + sweep) % 360)

                    if bot.rotate_towards(chassis_angle, target_angle):
                        bot.move("forward")

            time.sleep(0.1)

        except KeyboardInterrupt:
            print("\n\nBot shutting down. GG!")
            break
        except Exception as e:
            print(f"Error: {e}")
            time.sleep(1)


if __name__ == "__main__":
    main()
