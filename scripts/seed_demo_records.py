"""
向本地 SQLite 数据库写入几条覆盖 4 个年龄段、5 款小游戏与站内反馈的示例记录，
方便打开 collect.html 时立刻直观看到各年龄文件夹、自填/他填分类与游戏指标效果。
（重复运行幂等安全，不会重复灌入相同 submissionId）
"""
import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent / "backend"
sys.path.insert(0, str(BACKEND_DIR))

from fastapi.testclient import TestClient  # noqa: E402
from app.main import app  # noqa: E402


def main():
    with TestClient(app) as client:
        samples = [
            # 用户 1：成人自填答卷 + 红绿灯游戏 + 颜色干扰游戏
            {
                "type": "test",
                "appVersion": "v1.2",
                "anonymousId": "demo-browser-adult-001",
                "submissionId": "seed-test-adult-001",
                "researchConsent": True,
                "version": "20261129-1",
                "age": "adult",
                "role": "self",
                "answers": [3, 2, 3, 2, 1, 3, 2, 2, 3, 1, 2, 2],
            },
            {
                "type": "game",
                "appVersion": "v1.2",
                "anonymousId": "demo-browser-adult-001",
                "submissionId": "seed-game-gonogo-001",
                "age": "adult",
                "game": "gonogo",
                "completed": True,
                "metrics": {
                    "hits": 17,
                    "misses": 1,
                    "falseAlarms": 1,
                    "correctRejections": 5,
                    "reactionTimesMs": [368, 402, 385, 419, 390],
                },
            },
            {
                "type": "game",
                "appVersion": "v1.2",
                "anonymousId": "demo-browser-adult-001",
                "submissionId": "seed-game-stroop-001",
                "age": "adult",
                "game": "stroop",
                "completed": True,
                "metrics": {"correct": 26, "incorrect": 2},
            },
            # 用户 2：幼儿（学龄儿童 6-12 岁）家长代填 + 舒尔特方格
            {
                "type": "test",
                "appVersion": "v1.2",
                "anonymousId": "demo-browser-young-002",
                "submissionId": "seed-test-young-002",
                "researchConsent": True,
                "version": "20261129-1",
                "age": "young",
                "range": "school",
                "role": "parent",
                "answers": [2, 3, 2, 1, 2, 3, 2, 1, 2, 2, 1, 2],
            },
            {
                "type": "game",
                "appVersion": "v1.2",
                "anonymousId": "demo-browser-young-002",
                "submissionId": "seed-game-schulte-002",
                "age": "young",
                "game": "schulte",
                "completed": True,
                "metrics": {"elapsedMs": 14260, "errors": 1},
            },
            # 用户 3：老年专区子女观察 + 呼吸气泡 + 记忆翻牌
            {
                "type": "test",
                "appVersion": "v1.2",
                "anonymousId": "demo-browser-senior-003",
                "submissionId": "seed-test-senior-003",
                "researchConsent": True,
                "version": "20261129-1",
                "age": "senior",
                "role": "observer",
                "answers": [2, 2, 1, 2, 3, 1, 2, 2, 1, 2, 1, 1],
            },
            {
                "type": "game",
                "appVersion": "v1.2",
                "anonymousId": "demo-browser-senior-003",
                "submissionId": "seed-game-breath-003",
                "age": "senior",
                "game": "breath",
                "completed": True,
                "metrics": {"rounds": 5},
            },
            # 用户 4：青少年选择「不上传答卷」（仅存未上传状态）
            {
                "type": "test",
                "appVersion": "v1.2",
                "anonymousId": "demo-browser-youth-004",
                "submissionId": "seed-test-status-004",
                "researchConsent": False,
            },
            # 站内匿名反馈示例
            {
                "type": "feedback",
                "appVersion": "v1.2",
                "anonymousId": "demo-browser-adult-001",
                "topic": "resource",
                "message": "建议在成人专区补充国内三甲医院成人注意缺陷专病门诊的预约准备说明。",
            },
        ]
        for item in samples:
            r = client.post("/api/dio-data/submit", json=item)
            assert r.status_code == 201, r.text
        print("已成功写入示例研究记录，现在登录 collect.html 即可查看完整目录效果！")


if __name__ == "__main__":
    main()
