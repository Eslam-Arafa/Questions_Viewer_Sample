from viewer import create_app
from viewer.envfile import load_env

load_env()
app = create_app()

if __name__ == "__main__":
    app.run(debug=True)
