"""CTL-20: the tick-gap auto-pause, fail-closed aborts, and system notices."""

import asyncio

from test_actions import code, on_call, request

from controller import game as game_module


def notices(queue):
    out = []
    while not queue.empty():
        message = queue.get_nowait()
        if message["type"] == "system_notice":
            out.append(message["code"])
    return out


def test_missing_ticks_pause_an_active_round(tmp_path, monkeypatch):
    monkeypatch.setattr(game_module, "TICK_GAP_S", 0.05)

    async def main():
        game, rnd, link = await on_call(tmp_path)  # manual: no tick unless the test sends one
        queue = game.subscribe(rnd.id)
        await asyncio.sleep(0.2)
        return game, rnd, link, notices(queue)

    game, rnd, link, sent = asyncio.run(main())
    assert rnd.state == "PAUSED" and link.sent[-1] == {"type": "cmd.pause"} and sent == ["ticks_missing"]


def test_a_test_mode_clock_never_auto_pauses(tmp_path, monkeypatch):
    monkeypatch.setattr(game_module, "TICK_GAP_S", 0.05)

    async def main():
        game, rnd, link = await on_call(tmp_path)
        game.test_mode = True
        await link.tick()  # the runner's next wait sees the flag
        await asyncio.sleep(0.2)
        return rnd

    assert asyncio.run(main()).state == "ACTIVE"


def test_a_lost_link_aborts_with_a_notice_and_a_refund(tmp_path):
    async def main():
        game, rnd, link = await on_call(tmp_path)
        queue = game.subscribe(rnd.id)
        await game.act(rnd.id, request(1, "recycle_pool", "ledger"))
        for future, _ in link.pending.values():
            future.cancel()
        link.events.put_nowait({"type": "link.down"})
        for _ in range(10):
            await asyncio.sleep(0)
        return rnd, notices(queue)

    rnd, sent = asyncio.run(main())
    assert (rnd.state, rnd.abort_reason, rnd.budget_remaining, sent) == ("ABORTED", "sim_unavailable", 12, ["sim_unavailable"])


def test_a_lost_link_while_locked_is_an_isolation_failure(tmp_path):
    async def main():
        game, rnd, link = await on_call(tmp_path)
        game.locked = lambda: True  # sim closed the link after its own check failed
        link.events.put_nowait({"type": "link.down"})
        for _ in range(10):
            await asyncio.sleep(0)
        return rnd

    assert asyncio.run(main()).abort_reason == "isolation_check_failed"


def test_a_failed_periodic_check_aborts_a_paused_round_and_locks_the_game(tmp_path):
    async def main():
        game, rnd, link = await on_call(tmp_path)
        await game.pause(rnd.id)  # no ticks arrive while paused
        queue = game.subscribe(rnd.id)
        await game.fail_closed()  # not locked: nothing happens
        state = rnd.state
        game.locked = lambda: True
        await game.fail_closed()
        return state, rnd, link, notices(queue), await code(game.prepare())

    state, rnd, link, sent, prepare = asyncio.run(main())
    assert state == "PAUSED" and (rnd.state, rnd.abort_reason) == ("ABORTED", "isolation_check_failed")
    assert link.sent[-1] == {"type": "cmd.stop"} and sent == ["isolation_check_failed"] and prepare == (423, "locked")
