import pytest

from viewer import create_app


@pytest.fixture
def app():
    return create_app({"OB_URL": "", "TESTING": True})


@pytest.fixture
def client(app):
    return app.test_client()
