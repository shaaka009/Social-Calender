# Variables
PYTHON = python3
VENV = backendVenv
PIP = $(VENV)/bin/pip
PYTHON_VENV = $(VENV)/bin/python
NPM = npm

# Colors for terminal output
CYAN = \033[0;36m
GREEN = \033[0;32m
YELLOW = \033[0;33m
NC = \033[0m # No Color

.PHONY: help install run-backend run-frontend run-ops setup-backend setup-frontend clean test test-backend test-frontend submit-ios

# Default target
help:
	@echo "$(CYAN)Social Calendar Development Commands:$(NC)"
	@echo "$(GREEN)make install$(NC)        - Install all dependencies (frontend & backend)"
	@echo "$(GREEN)make setup-backend$(NC)  - Set up Python virtual environment and install backend dependencies"
	@echo "$(GREEN)make setup-frontend$(NC) - Install frontend dependencies"
	@echo "$(GREEN)make run-backend$(NC)    - Start Django development server"
	@echo "$(GREEN)make run-frontend$(NC)   - Start Expo development server"
	@echo "$(GREEN)make run-ops$(NC)        - Start the local ops console (http://127.0.0.1:8765)"
	@echo "$(GREEN)make test$(NC)           - Run all tests (backend + frontend)"
	@echo "$(GREEN)make test-backend$(NC)   - Run Django backend tests"
	@echo "$(GREEN)make test-frontend$(NC)  - Run frontend tests"
	@echo "$(GREEN)make submit-ios$(NC)     - Production iOS build, then submit it to App Store Connect"
	@echo "$(GREEN)make clean$(NC)          - Remove virtual environment and node_modules"
	@echo "$(GREEN)make migrate$(NC)        - Run Django database migrations"
	@echo "$(YELLOW)Note: Run 'make install' first time setup$(NC)"

# Install all dependencies
install: setup-backend setup-frontend

# Backend setup
setup-backend:
	@echo "$(CYAN)Setting up Python virtual environment...$(NC)"
	$(PYTHON) -m venv $(VENV)
	@echo "$(CYAN)Installing backend dependencies...$(NC)"
	$(PIP) install -r requirements.txt

# Frontend setup
setup-frontend:
	@echo "$(CYAN)Installing frontend dependencies...$(NC)"
	$(NPM) install

# Run backend server
run-backend:
	@echo "Starting Django development server... "
	cd djangoproject && ../backendVenv/bin/python manage.py runserver 0.0.0.0:8000

# Run frontend development server
run-frontend:
	@echo "$(CYAN)Starting Expo development server...$(NC)"
	$(NPM) run start

# Local operator console. Loads OPS_RENDER_DATABASE_URL from .env itself.
run-ops:
	@echo "$(CYAN)Starting ops console...$(NC)"
	$(PYTHON_VENV) ops-console/server.py

# Clean up
clean:
	@echo "$(CYAN)Cleaning up...$(NC)"
	rm -rf $(VENV)
	rm -rf node_modules

# Database migrations
migrate:
	@echo "$(CYAN)Running database migrations...$(NC)"
	cd djangoproject && ../$(PYTHON_VENV) manage.py migrate 

reset-db:
	@echo "$(CYAN)Resetting database...$(NC)"
	cd djangoproject && ../$(PYTHON_VENV) manage.py reset_db

# Test commands
test: test-backend

# Backend tests
test-backend:
	@echo "$(CYAN)Running Django backend tests...$(NC)"
	cd djangoproject && ../$(PYTHON_VENV) manage.py test

# Frontend checks (no unit tests yet — run the linter)
test-frontend:
	@echo "$(CYAN)Running frontend lint...$(NC)"
	$(NPM) run lint

# Cloud build, then submit that build. autoIncrement in eas.json bumps the
# build number; --auto-submit sends this build only if the build succeeds.
submit-ios:
	@echo "$(CYAN)Building and submitting production iOS app...$(NC)"
	npx eas-cli build -p ios --profile production --auto-submit