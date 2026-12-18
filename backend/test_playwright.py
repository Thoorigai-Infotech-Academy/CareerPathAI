import os

import pytest


pytestmark = pytest.mark.skipif(
    os.getenv("RUN_BROWSER_TESTS") != "1",
    reason="Set RUN_BROWSER_TESTS=1 and start the local API to run browser smoke tests.",
)


def test_api_documentation():
    from playwright.sync_api import sync_playwright

    with sync_playwright() as p:

        browser = p.chromium.launch(headless=True)

        page = browser.new_page()

        page.goto("http://127.0.0.1:8001/docs")

        page.wait_for_load_state("networkidle")

        assert "FastAPI" in page.title()

        print("Swagger documentation opened successfully!")

        browser.close()