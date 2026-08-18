"""Celery configuration for Phase 3 long-running operations."""
import os
from celery import Celery
from kombu import Exchange, Queue

# Get Redis URL from environment
redis_url = os.getenv("REDIS_URL", "redis://localhost:6379/0")

app = Celery("cloudvizual")

# Configure Celery
app.conf.update(
    broker_url=redis_url,
    result_backend=redis_url,
    task_serializer="json",
    accept_content=["json"],
    result_serializer="json",
    timezone="UTC",
    enable_utc=True,
    task_track_started=True,
    task_time_limit=10 * 60,  # 10 min hard limit
    task_soft_time_limit=9 * 60,  # 9 min soft limit
    default_queue="default",
    default_exchange_type="direct",
    default_retry_delay=60,
    max_retries=3,
)

# Define queues
app.conf.task_queues = (
    Queue("default", Exchange("default"), routing_key="default"),
    Queue("terraform", Exchange("terraform"), routing_key="terraform"),
    Queue("security", Exchange("security"), routing_key="security"),
)

# Route tasks to appropriate queues
app.conf.task_routes = {
    "app.tasks.run_terraform_plan": {"queue": "terraform", "routing_key": "terraform"},
    "app.tasks.run_terraform_apply": {"queue": "terraform", "routing_key": "terraform"},
    "app.tasks.run_checkov_scan": {"queue": "security", "routing_key": "security"},
}


@app.task(bind=True)
def debug_task(self):
    """Debug task for testing Celery."""
    print(f"Request: {self.request!r}")
