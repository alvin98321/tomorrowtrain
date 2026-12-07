# ============================================================
# 車站座標（供網站「附近車站」功能使用）
#   Rail/TRA/Station、Rail/THSR/Station，各 1 次 API 呼叫，每 30 天更新一次。
# 使用前先呼叫 init()。
# ============================================================

import json
import os
from datetime import datetime, timedelta

API_ROOT = "https://tdx.transportdata.tw/api/basic/v2/Rail/"
TRA_URL = API_ROOT + "TRA/Station"
THSR_URL = API_ROOT + "THSR/Station"

MAX_AGE_DAYS = 30
MIN_TRA = 100      # 少於這個站數視為異常資料
MIN_THSR = 10

_cfg = {"base_dir": ".", "get": None, "now": None, "on_change": None}


def init(base_dir, tdx_get_json, taiwan_now, on_change=None):
    _cfg.update(base_dir=base_dir, get=tdx_get_json, now=taiwan_now, on_change=on_change)


def path():
    return os.path.join(_cfg["base_dir"], "station_positions.json")


def _parse(data):
    """TDX 車站清單 -> {四位站碼: [緯度, 經度]}。"""
    if isinstance(data, dict):
        for value in data.values():
            if isinstance(value, list):
                data = value
                break
    if not isinstance(data, list):
        raise ValueError("TDX 回傳格式不符：預期為車站清單。")

    result = {}
    for item in data:
        if not isinstance(item, dict):
            continue
        position = item.get("StationPosition") or {}
        lat, lon = position.get("PositionLat"), position.get("PositionLon")
        station_id = str(item.get("StationID", "")).strip()
        if station_id and isinstance(lat, (int, float)) and isinstance(lon, (int, float)):
            result[station_id.zfill(4)] = [round(lat, 4), round(lon, 4)]
    return result


def refresh():
    """下載臺鐵、高鐵車站座標並存檔；資料異常時丟出例外，原有檔案不動。"""
    tra = _parse(_cfg["get"](TRA_URL))
    thsr = _parse(_cfg["get"](THSR_URL))
    if len(tra) < MIN_TRA or len(thsr) < MIN_THSR:
        raise ValueError(f"車站座標數量異常（臺鐵 {len(tra)}、高鐵 {len(thsr)}），保留原有檔案。")

    payload = {"updated_at": _cfg["now"]().isoformat(), "tra": tra, "thsr": thsr}
    temp = path() + ".tmp"
    with open(temp, "w", encoding="utf-8") as file:
        json.dump(payload, file, ensure_ascii=False, separators=(",", ":"))
    os.replace(temp, path())
    if _cfg["on_change"]:
        _cfg["on_change"]("stations_pos")
    print(f"車站座標更新完成：臺鐵 {len(tra)} 站、高鐵 {len(thsr)} 站。")
    return payload


def load():
    try:
        with open(path(), "r", encoding="utf-8") as file:
            payload = json.load(file)
    except (FileNotFoundError, json.JSONDecodeError, OSError):
        return None
    if isinstance(payload, dict) and isinstance(payload.get("tra"), dict) and isinstance(payload.get("thsr"), dict):
        return payload
    return None


def is_stale():
    payload = load()
    if not payload:
        return True
    try:
        updated = datetime.fromisoformat(payload["updated_at"])
        return _cfg["now"]() - updated >= timedelta(days=MAX_AGE_DAYS)
    except (KeyError, ValueError, TypeError):
        return True


def public_bytes():
    """給網站的公開檔案內容；沒有資料時回傳 None。"""
    payload = load()
    if not payload:
        return None
    return json.dumps(
        {"v": 1, "updated_at": payload.get("updated_at"), "tra": payload["tra"], "thsr": payload["thsr"]},
        ensure_ascii=False, separators=(",", ":"),
    ).encode("utf-8")
