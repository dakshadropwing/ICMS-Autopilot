def test_categories_guest_ok(client):
    assert client.get("/api/package-categories").status_code == 200


def test_categories_valid_token_ok(client, make_user):
    admin = make_user(role="admin", email="cat_admin@tenant1.com")
    assert client.get("/api/package-categories", headers=admin["headers"]).status_code == 200


def test_categories_invalid_token_is_401_not_guest_fallback(client):
    r = client.get("/api/package-categories", headers={"Authorization": "Bearer not-a-real-token"})
    assert r.status_code == 401
