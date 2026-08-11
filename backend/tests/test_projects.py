def test_create_project(client):
    response = client.post("/api/projects", json={"name": "My Project", "description": "Test"})
    assert response.status_code == 201
    data = response.json()
    assert data["name"] == "My Project"
    assert data["description"] == "Test"
    assert "id" in data


def test_list_projects(client):
    client.post("/api/projects", json={"name": "Project A"})
    client.post("/api/projects", json={"name": "Project B"})
    response = client.get("/api/projects")
    assert response.status_code == 200
    assert len(response.json()) == 2


def test_get_project(client):
    created = client.post("/api/projects", json={"name": "My Project"}).json()
    response = client.get(f"/api/projects/{created['id']}")
    assert response.status_code == 200
    assert response.json()["name"] == "My Project"


def test_get_project_not_found(client):
    response = client.get("/api/projects/999")
    assert response.status_code == 404


def test_delete_project(client):
    created = client.post("/api/projects", json={"name": "To Delete"}).json()
    response = client.delete(f"/api/projects/{created['id']}")
    assert response.status_code == 204
    # Verify it's gone
    response = client.get(f"/api/projects/{created['id']}")
    assert response.status_code == 404


def test_delete_project_not_found(client):
    response = client.delete("/api/projects/999")
    assert response.status_code == 404
