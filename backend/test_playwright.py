from playwright.sync_api import sync_playwright

def test_api_documentation():
    with sync_playwright() as p:

        browser = p.chromium.launch(headless=True)

        page = browser.new_page()

        page.goto("http://127.0.0.1:8001/docs")

        page.wait_for_load_state("networkidle")

        assert "FastAPI" in page.title()

        print("Swagger documentation opened successfully!")

        browser.close()


test_api_documentation()