
import json
import os
import tarfile
import tempfile
import urllib.request
from pathlib import PurePosixPath

import duckdb

REPO_API = "https://api.github.com/repos/florentfougeres/OpenFootballBase-Data/releases/latest"
PLAYER_NAME = "Granit Xhaka"


def get_json(url):
    request = urllib.request.Request(
        url,
        headers={"User-Agent": "Sunderland-Arabic"}
    )
    with urllib.request.urlopen(request, timeout=60) as response:
        return json.loads(response.read().decode("utf-8"))


def main():
    print("جاري البحث عن أحدث إصدار من قاعدة البيانات...")

    release = get_json(REPO_API)

    asset = next(
        (
            item for item in release.get("assets", [])
            if item["name"] == "openfootballbase-data.tar.gz"
        ),
        None
    )

    if not asset:
        raise RuntimeError("لم يتم العثور على ملف قاعدة البيانات.")

    print("الإصدار:", release.get("tag_name"))
    print("جاري تحميل قاعدة البيانات...")

    request = urllib.request.Request(
        asset["browser_download_url"],
        headers={"User-Agent": "Sunderland-Arabic"}
    )

    with tempfile.TemporaryDirectory() as temp_dir:
        archive_path = os.path.join(temp_dir, "database.tar.gz")

        with urllib.request.urlopen(request, timeout=300) as response:
            with open(archive_path, "wb") as output:
                while True:
                    chunk = response.read(1024 * 1024)
                    if not chunk:
                        break
                    output.write(chunk)

        print("اكتمل التحميل. جاري استخراج ملف المسيرة...")

        parquet_files = []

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
                            f"career_{len(parquet_files)}.parquet"
                        )

                        with source, open(destination, "wb") as output:
                            output.write(source.read())

                        parquet_files.append(destination)

        if not parquet_files:
            raise RuntimeError("لم يتم العثور على ملفات المسيرة الكروية.")

        connection = duckdb.connect(database=":memory:")

        for file_path in parquet_files:
            safe_path = file_path.replace("'", "''")

            rows = connection.execute(
                f"""
                SELECT player, years_raw, club_name, apps, goals,
                       source_title
                FROM read_parquet('{safe_path}')
                WHERE lower(player) LIKE '%xhaka%'
                ORDER BY seq
                """
            ).fetchall()

            if rows:
                print("\nتم العثور على بيانات اللاعب:")
                for row in rows:
                    print(json.dumps(row, ensure_ascii=False))
                return

        print("لم يتم العثور على Granit Xhaka في قاعدة البيانات.")


if __name__ == "__main__":
    main()
