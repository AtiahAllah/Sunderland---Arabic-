
import json
import os
import tarfile
import tempfile
import urllib.request
import unicodedata
from pathlib import PurePosixPath
from datetime import datetime, timezone

import duckdb

REPO_API = (
    "https://api.github.com/repos/"
    "florentfougeres/OpenFootballBase-Data/releases/latest"
)


def normalize_name(name):
    name = unicodedata.normalize("NFD", str(name or ""))
    name = "".join(
        char for char in name
        if unicodedata.category(char) != "Mn"
    )
    return "".join(
        char.casefold() for char in name if char.isalnum()
    )


def get_json(url):
    request = urllib.request.Request(
        url,
        headers={"User-Agent": "Sunderland-Arabic"}
    )

    with urllib.request.urlopen(request, timeout=60) as response:
        return json.loads(response.read().decode("utf-8"))


def download_database(url, destination):
    request = urllib.request.Request(
        url,
        headers={"User-Agent": "Sunderland-Arabic"}
    )

    with urllib.request.urlopen(request, timeout=300) as response:
        with open(destination, "wb") as output:
            while True:
                chunk = response.read(1024 * 1024)

                if not chunk:
                    break

                output.write(chunk)


def extract_career_files(archive_path, temp_dir):
    files = []

    with tarfile.open(archive_path, "r:gz") as archive:
        for member in archive.getmembers():
            parts = PurePosixPath(member.name).parts

            if (
                member.isfile()
                and "career" in parts
                and member.name.endswith(".parquet")
            ):
                source = archive.extractfile(member)

                if source:
                    destination = os.path.join(
                        temp_dir,
                        f"career_{len(files)}.parquet"
                    )

                    with source, open(destination, "wb") as output:
                        output.write(source.read())

                    files.append(destination)

    return files


def remove_duplicates(rows):
    unique = {}

    for row in rows:
        player, years, club, apps, goals, seq = row

        key = (
            normalize_name(player),
            str(years or "").strip(),
            str(club or "").strip().casefold(),
            apps,
            goals
        )

        if key not in unique:
            unique[key] = row

    return list(unique.values())


def update_player_career():
    root = os.path.dirname(
        os.path.dirname(os.path.abspath(__file__))
    )

    squad_path = os.path.join(root, "squad.json")
    output_path = os.path.join(root, "player-career.json")

    if not os.path.exists(squad_path):
        raise RuntimeError("ملف squad.json غير موجود.")

    with open(squad_path, "r", encoding="utf-8") as file:
        squad_data = json.load(file)

    squad = squad_data.get("squad", [])

    if not squad:
        raise RuntimeError("قائمة اللاعبين فارغة.")

    old_data = {}

    if os.path.exists(output_path):
        with open(output_path, "r", encoding="utf-8") as file:
            old_data = json.load(file)

    players_data = dict(old_data.get("players", {}))

    print("جاري تحميل أحدث إصدار من قاعدة البيانات...")

    release = get_json(REPO_API)

    asset = next(
        (
            item for item in release.get("assets", [])
            if item.get("name") == "openfootballbase-data.tar.gz"
        ),
        None
    )

    if not asset:
        raise RuntimeError("لم يتم العثور على ملف قاعدة البيانات.")

    print("الإصدار:", release.get("tag_name"))

    with tempfile.TemporaryDirectory() as temp_dir:
        archive_path = os.path.join(temp_dir, "database.tar.gz")

        print("جاري تحميل قاعدة البيانات...")

        download_database(
            asset["browser_download_url"],
            archive_path
        )

        print("جاري استخراج بيانات المسيرة...")

        career_files = extract_career_files(
            archive_path,
            temp_dir
        )

        if not career_files:
            raise RuntimeError(
                "لم يتم العثور على ملفات المسيرة الكروية."
            )

        connection = duckdb.connect(database=":memory:")

        all_rows = []

        for file_path in career_files:
            safe_path = file_path.replace("'", "''")

            rows = connection.execute(
                f"""
                SELECT player, years_raw, club_name,
                       apps, goals, seq
                FROM read_parquet('{safe_path}')
                """
            ).fetchall()

            all_rows.extend(rows)

        connection.close()

        print("عدد السجلات قبل إزالة التكرار:", len(all_rows))

        all_rows = remove_duplicates(all_rows)

        print("عدد السجلات بعد إزالة التكرار:", len(all_rows))

        matched_count = 0

        for player in squad:
            player_name = player.get("name", "").strip()

            if not player_name:
                continue

            wanted_name = normalize_name(player_name)

            matches = [
                row for row in all_rows
                if normalize_name(row[0]) == wanted_name
            ]

            if not matches:
                print("لم يتم العثور على:", player_name)
                continue

            matches.sort(
                key=lambda row: (
                    row[5] if row[5] is not None else 0
                )
            )

            career = []
            clubs = []

            for row in matches:
                source_name, years, club, apps, goals, seq = row

                if not club:
                    continue

                if club not in clubs:
                    clubs.append(club)

                career.append({
                    "season": years or "",
                    "period": years or "",
                    "club": club,
                    "league": "سجل المسيرة",
                    "allAppearances": apps,
                    "allGoals": goals
                })

            if not career:
                print("لا توجد سجلات صالحة للاعب:", player_name)
                continue

            players_data[player_name] = {
                "clubs": clubs,
                "career": career
            }

            matched_count += 1

            print(
                f"تم تحديث {player_name}: "
                f"{len(career)} سجل، {len(clubs)} أندية"
            )

    if matched_count == 0:
        raise RuntimeError(
            "لم يتم العثور على أي لاعب. لم يتم تغيير الملف."
        )

    output = {
        "updatedAt": datetime.now(timezone.utc).isoformat(),
        "source": "OpenFootballBase-Data",
        "sourceVersion": release.get("tag_name"),
        "players": players_data
    }

    with open(output_path, "w", encoding="utf-8") as file:
        json.dump(output, file, ensure_ascii=False, indent=2)
        file.write("\n")

    print("--------------------------------")
    print("اكتمل تحديث المسيرة الكروية.")
    print("عدد اللاعبين الذين تم تحديثهم:", matched_count)
    print("عدد اللاعبين في الملف:", len(players_data))


if __name__ == "__main__":
    update_player_career()
