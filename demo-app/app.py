"""Simple Python web server for testing cloud deployment."""
from http.server import HTTPServer, BaseHTTPRequestHandler
import json
import os
import datetime

class AppHandler(BaseHTTPRequestHandler):
    def do_GET(self):
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.end_headers()
        
        hostname = os.uname().nodename if hasattr(os, 'uname') else os.environ.get('COMPUTERNAME', 'unknown')
        
        html = f"""<!DOCTYPE html>
<html>
<head>
    <title>CloudVisual Demo App</title>
    <style>
        * {{ margin: 0; padding: 0; box-sizing: border-box; }}
        body {{ 
            font-family: 'Segoe UI', sans-serif;
            background: linear-gradient(135deg, #0f0c29, #302b63, #24243e);
            color: #fff;
            min-height: 100vh;
            display: flex;
            align-items: center;
            justify-content: center;
        }}
        .card {{
            background: rgba(255,255,255,0.05);
            border: 1px solid rgba(255,255,255,0.1);
            border-radius: 16px;
            padding: 40px;
            backdrop-filter: blur(10px);
            text-align: center;
            max-width: 500px;
        }}
        h1 {{ font-size: 2rem; margin-bottom: 12px; }}
        .badge {{
            display: inline-block;
            background: linear-gradient(90deg, #00f0ff, #7c3aed);
            padding: 4px 16px;
            border-radius: 20px;
            font-size: 12px;
            font-weight: 600;
            margin-bottom: 20px;
        }}
        .info {{ color: #aaa; font-size: 14px; margin: 8px 0; }}
        .info span {{ color: #00f0ff; font-weight: 600; }}
    </style>
</head>
<body>
    <div class="card">
        <div class="badge">DEPLOYED VIA CLOUDVISUAL</div>
        <h1>Hello from Cloud!</h1>
        <p class="info">Host: <span>{hostname}</span></p>
        <p class="info">Time: <span>{datetime.datetime.now().isoformat()}</span></p>
        <p class="info">Port: <span>8080</span></p>
        <p class="info">Python: <span>{os.sys.version.split()[0]}</span></p>
    </div>
</body>
</html>"""
        self.wfile.write(html.encode())

if __name__ == "__main__":
    port = int(os.environ.get("PORT", 8080))
    server = HTTPServer(("0.0.0.0", port), AppHandler)
    print(f"Server running on port {port}")
    server.serve_forever()
