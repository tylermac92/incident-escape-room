"""CTL-18: the stream's messages, hidden-field stripping, reconnects, and the metric history."""

import asyncio
import json

import pytest
from fakes import CONTENT, FakeSim
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect
from test_actions import BROKEN, on_call, request
from test_declare import HEALS

from controller import app as app_module
from controller.game import Game

SPOILERS = ('"scenario_id"', '"effect_class"', '"held"', '"fault"', '"hidden"', '"seed"', '"t_onset_ms"', '"score"')


def drain(queue):
    out = []
    while not queue.empty():
        out.append(queue.get_nowait())
    return out


def test_play_is_streamed_without_hidden_fields_until_the_debrief(tmp_path):
    async def main():
        game, rnd, link = await on_call(tmp_path, HEALS)
        queue = game.subscribe(rnd.id)
        await game.act(rnd.id, request(1, "recycle_pool", "ledger"))
        link.neutralized = True
        await link.tick(65)
        await game.declare(rnd.id)
        return drain(queue)

    messages = asyncio.run(main())
    kinds = [m["type"] for m in messages]
    assert kinds[0] == "snapshot" and {"action_update", "state_change", "alert"} <= set(kinds)
    seqs = [m["seq"] for m in messages[1:]]
    assert seqs == sorted(set(seqs))
    debrief_at = next(i for i, m in enumerate(messages) if m.get("to") == "DEBRIEF")
    before = json.dumps(messages[:debrief_at + 1])
    assert not [s for s in SPOILERS if s in before]
    actions = [m["action"]["status"] for m in messages if m["type"] == "action_update"]
    assert actions == ["pending", "completed"]
    snapshot = next(m for m in messages if m["type"] == "snapshot")
    assert {"services", "config", "recent_changes", "health_checks", "timer_remaining_s", "budget_remaining"} <= set(snapshot)
    assert snapshot["alert_thresholds"]["api_latency_p95_ms"] == 1000


def test_nothing_is_streamed_during_the_preroll(tmp_path):
    async def main():
        link = FakeSim(BROKEN, manual=True)
        game = Game(link, lambda: False, tmp_path / "session.json")
        game.content = CONTENT
        await game.new_session("standard")
        rnd = await game.prepare()
        queue = game.subscribe(rnd.id)
        assert queue.empty()  # no snapshot while PREPARING
        while rnd.state == "PREPARING":
            await asyncio.sleep(0)
        return drain(queue)

    messages = asyncio.run(main())
    assert [(m["type"], m.get("to")) for m in messages] == [("state_change", "BRIEFING"), ("snapshot", None)]
    assert messages[1]["state"] == "BRIEFING" and messages[1]["alerts"]  # the page, in the full snapshot


def test_a_reconnecting_client_gets_a_full_snapshot_first(tmp_path):
    async def main():
        game, rnd, link = await on_call(tmp_path)
        await link.tick(3)
        first = game.subscribe(rnd.id)
        game.unsubscribe(first)
        await link.tick()
        return drain(first), drain(game.subscribe(rnd.id))

    gone, fresh = asyncio.run(main())
    assert [m["type"] for m in gone] == ["snapshot"]  # nothing after unsubscribing
    assert [m["type"] for m in fresh] == ["snapshot"] and fresh[0]["t_ms"] == gone[0]["t_ms"] + 1000


def test_metric_history_is_the_buffer_after_since_ms(tmp_path):
    async def main():
        game, rnd, link = await on_call(tmp_path)
        return game, rnd

    game, rnd = asyncio.run(main())
    samples = game.metric_history(rnd.id, -1)["samples"]
    assert len(samples) == 731 and set(samples[0]) == {"t_ms", "services"}  # the pre-roll and T0 + 1 s
    assert [s["t_ms"] for s in game.metric_history(rnd.id, 729_000)["samples"]] == [730_000, 731_000]
    assert game.metrics.maxlen == 900


def test_the_routes():
    client = TestClient(app_module.app)
    with pytest.raises(WebSocketDisconnect) as closed:
        with client.websocket_connect("/api/rounds/r_x/stream") as ws:
            ws.receive_json()
    assert closed.value.code == 4404
    response = client.get("/api/rounds/r_x/metrics?since_ms=0")
    assert (response.status_code, response.json()["error"]["code"]) == (404, "not_found")


def test_the_view_carries_the_stability_nudge(tmp_path):
    async def main():
        game, rnd, link = await on_call(tmp_path, HEALS)  # healthy from T0 + 6 s
        await link.tick(184)
        before = game.view(rnd)["nudged"]
        await link.tick()  # T0 + 186 s: 180 s stable
        return before, game.view(rnd)["nudged"]

    assert asyncio.run(main()) == (False, True)
