#!/usr/bin/env python3
"""Test response_time calculation logic"""

# Test messages (from earlier test)
messages = [
    {"id": 1, "type": "incoming", "timestamp": 1758788781, "text": "Client msg 1"},
    {"id": 2, "type": "outgoing", "timestamp": 1758788789, "text": "Bot reply 1"},
    {"id": 3, "type": "incoming", "timestamp": 1758788816, "text": "Client msg 2"},
    {"id": 4, "type": "outgoing", "timestamp": 1758788824, "text": "Bot reply 2"},
    {"id": 5, "type": "incoming", "timestamp": 1758788888, "text": "Client msg 3"},
    {"id": 6, "type": "outgoing", "timestamp": 1758788894, "text": "Bot reply 3"},
    {"id": 7, "type": "incoming", "timestamp": 1758788990, "text": "Client msg 4"},
    {"id": 8, "type": "outgoing", "timestamp": 1758789515, "text": "Operator reply"},
]

def calculate_response_time(messages):
    """Calculate average response time"""
    response_times = []

    for i, msg in enumerate(messages):
        if msg["type"] == "incoming":
            # Find next outgoing message
            for j in range(i + 1, len(messages)):
                next_msg = messages[j]
                if next_msg["type"] == "outgoing":
                    response_time = next_msg["timestamp"] - msg["timestamp"]
                    if response_time > 0:
                        response_times.append(response_time)
                        print(f"Client @ {msg['timestamp']}: {msg['text']}")
                        print(f"Reply @ {next_msg['timestamp']}: {next_msg['text']}")
                        print(f"⏱️  Response time: {response_time}s ({response_time//60}m {response_time%60}s)\n")
                    break

    if response_times:
        avg = int(sum(response_times) / len(response_times))
        print(f"="*60)
        print(f"Total responses: {len(response_times)}")
        print(f"Response times: {response_times}")
        print(f"Average: {avg}s ({avg//60}m {avg%60}s)")
        print(f"="*60)
        return avg

    return None

# Test
print("Testing response_time calculation:\n")
avg_response_time = calculate_response_time(messages)
