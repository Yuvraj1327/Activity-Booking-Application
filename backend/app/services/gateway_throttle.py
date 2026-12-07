"""Keeps us from asking the payment gateway about the same payment over and over.

Two callers re-check a still-open payment with Razorpay: the customer's app (``GET /payments/{id}``
while it waits for a confirmation) and the background sweep. Without a limit, every app poll and every
sweep tick became one Razorpay GET per open payment, for ever.

This is an in-process, best-effort limiter. It only ever causes us to SKIP a gateway call that was made
a moment ago; it never decides what a payment's state is. If the process restarts, or several API
instances run, the worst case is a few extra gateway calls, never a missed confirmation (the webhook
and the next allowed check still apply the real result).
"""

import time
from collections.abc import Callable, Hashable


class CheckThrottle:
    def __init__(self, clock: Callable[[], float] = time.monotonic, max_entries: int = 5000) -> None:
        self._clock = clock
        self._max = max_entries
        self._last: dict[Hashable, float] = {}

    def due(self, key: Hashable, min_interval_seconds: float) -> bool:
        """True when `key` was never checked, or was last checked at least `min_interval_seconds` ago."""
        if min_interval_seconds <= 0:
            return True
        last = self._last.get(key)
        return last is None or self._clock() - last >= min_interval_seconds

    def mark(self, key: Hashable) -> None:
        if len(self._last) >= self._max:  # bounded memory: forget the older half
            for k, _ in sorted(self._last.items(), key=lambda kv: kv[1])[: self._max // 2]:
                del self._last[k]
        self._last[key] = self._clock()

    def forget(self, key: Hashable) -> None:
        self._last.pop(key, None)

    def clear(self) -> None:
        self._last.clear()


#: Shared by the customer-triggered check and the background sweep (one gateway call serves both).
payment_checks = CheckThrottle()
