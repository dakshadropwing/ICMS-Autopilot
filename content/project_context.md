# Project Context: International Courier Management System (ICMS)

## Product Overview
ICMS is an integrated logistics and business management platform connecting customer booking, rate calculation, courier selection, pickup operations, shipment processing, tracking, payment, CRM, marketing, and reporting into one unified workflow.

## Target Architecture & Technology Stack (Per Sprint Plan)
- **Frontend**: Next.js, React, Tailwind CSS
- **Backend**: FastAPI (Python), REST API
- **Database**: PostgreSQL (Relational), Redis (Caching)
- **ORM**: SQLAlchemy with Alembic migrations
- **Mobile Apps**: Flutter (Dart), Firebase Cloud Messaging (FCM), SQLite for Offline sync (Note: Mobile apps are handled by the App Dev Team).

## Development Approach
- **Monorepo Structure**: Web frontend and FastAPI backend in a single repository.
- **Sprint Plan**: 10-Day intensive sprint. We are currently on Day 1/2 (Foundation & Setup).
- **Current Phase**: Migration from existing PHP architecture to the new Next.js + FastAPI stack.

## Important Decisions & Context
- The pricing engine and courier integration layer are critical components.
- The project is divided into stages: Foundation, Core Modules, Operations & Payments, Admin/CRM/Tracking, Integration & QA, Deployment.
