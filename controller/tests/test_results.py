"""CTL-17: one results line per completed round, the debrief_closed_at follow-up, and save failure."""

import asyncio
import base64
import json
import zlib

from test_actions import on_call, request
from test_declare import HEALS

from controller.debrief import SAVE_FAILED
from controller.game import BUILD_VERSION


async def declared(tmp_path):
    game, rnd, link = await on_call(tmp_path, HEALS)
    await game.act(rnd.id, request(1, "recycle_pool", "ledger"))
    link.neutralized = True
    await link.tick(65)
    await game.declare(rnd.id)
    return game, rnd


def lines(game):
    return [json.loads(line) for line in game.results.read_text().splitlines()]


def test_a_completed_round_appends_one_line_then_a_follow_up(tmp_path):
    async def main():
        game, rnd = await declared(tmp_path)
        written = lines(game)
        await game.prepare()  # leaves the debrief: debrief_closed_at is now known
        return game, rnd, written

    game, rnd, written = asyncio.run(main())
    [line] = written
    assert (line["id"], line["scenario_id"], line["seed"], line["mode"], line["outcome"]) == (
        rnd.id, rnd.scenario_id, rnd.seed, "standard", "recovered")
    assert (line["pack_version"], line["build_version"], line["score"]) == ("1.0.0", BUILD_VERSION, rnd.score)
    assert line["ttr_s"] == 6 and line["on_call_at"] and line["debrief_opened_at"] and line["debrief_closed_at"] is None
    assert [a["type"] for a in line["actions"]] == ["recycle_pool"] and line["actions"][0]["effect_class"]
    assert "debrief" not in line and "state" not in line
    log = json.loads(zlib.decompress(base64.b64decode(line["events_zlib_b64"])))
    assert [e["kind"] for e in log][-3:] == ["declaration", "state_change", "state_change"]  # RESOLVED, DEBRIEF
    assert lines(game)[1] == {"round_id": rnd.id, "debrief_closed_at": rnd.debrief_closed_at}
    assert rnd.debrief["note"] is None


def test_an_unwritable_results_file_still_completes_the_round(tmp_path):
    async def main():
        game, rnd, link = await on_call(tmp_path, HEALS)
        game.results.mkdir()  # opening it for append now fails
        link.neutralized = True
        await link.tick(65)
        await game.declare(rnd.id)
        return game, rnd

    game, rnd = asyncio.run(main())
    assert rnd.state == "DEBRIEF" and game.debrief(rnd.id)["note"] == SAVE_FAILED
