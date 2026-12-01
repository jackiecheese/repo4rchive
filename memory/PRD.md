# Digital Yearbook - Product Requirements Document

## Original Problem Statement
Build a digital yearbook web app where users can sign up, find their class page and upload photos and documents as a time capsule for the class. Also includes a bulletin board feature where each user gets a board and other classmates can add post-it stickers with notes and photos. Theme: nostalgic early internet HTML websites (like The Notebook Project/Unsent Project).

## User Personas
1. **Students/Alumni** - Want to preserve class memories, leave notes for friends
2. **Class Organizers** - Create and manage class pages, share join codes

## Core Requirements
### Authentication
- Email/password registration and login
- Google OAuth social login (Emergent-managed)

### Class Management
- Create classes with name, graduation year, school name
- 6-character join codes for easy sharing
- View class members list

### Time Capsule
- Upload photos and documents to class time capsule
- Add captions to uploads
- View all class memories

### Bulletin Boards
- Each user has a personal bulletin board
- Classmates can add post-it notes (multiple colors)
- Classmates can add photos with flip-to-back notes
- Post-it zoom interaction on click
- Photo flip animation to reveal back note
- Thumbtack decorations

## What's Been Implemented (March 2026)
- [x] Complete backend API with FastAPI + MongoDB
- [x] Object Storage integration for file uploads
- [x] Email/password + Google OAuth authentication
- [x] Class creation with join codes
- [x] Class joining and member listing
- [x] Time capsule file upload system
- [x] Bulletin board with post-its (4 colors)
- [x] Photo uploads with back notes
- [x] Post-it zoom modal
- [x] Photo flip animation
- [x] Nostalgic UI theme (typewriter fonts, post-its, cork board, Win95 buttons)

## Technical Stack
- **Frontend**: React, TailwindCSS, Shadcn/UI components
- **Backend**: FastAPI, MongoDB, JWT auth
- **Storage**: Emergent Object Storage
- **Auth**: JWT + Emergent Google OAuth

## P0 Features Remaining
- None - MVP complete

## P1 Features (Next Phase)
- Photo/document viewing modal in time capsule
- Delete own post-its/photos
- Edit class description
- Profile pictures

## P2 Features (Future)
- Class graduation countdown
- Memory timeline view
- Export yearbook as PDF
- Invite via email

## Next Tasks
1. Add ability to view full-size capsule photos
2. Add delete functionality for own content
3. Test Google OAuth flow in production
