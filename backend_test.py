#!/usr/bin/env python3

import requests
import sys
import json
import time
from datetime import datetime
import os

class DigitalYearbookAPITester:
    def __init__(self, base_url="https://notebook-project.preview.emergentagent.com"):
        self.base_url = base_url
        self.api_url = f"{base_url}/api"
        self.token = None
        self.user_data = None
        self.tests_run = 0
        self.tests_passed = 0
        self.test_results = []

    def log_test(self, name, success, details=""):
        """Log test result"""
        self.tests_run += 1
        if success:
            self.tests_passed += 1
            print(f"✅ {name}")
        else:
            print(f"❌ {name} - {details}")
        
        self.test_results.append({
            "test": name,
            "success": success,
            "details": details
        })

    def test_health_check(self):
        """Test basic health endpoints"""
        try:
            # Test root endpoint
            response = requests.get(f"{self.api_url}/", timeout=10)
            success = response.status_code == 200
            self.log_test("API Root Health Check", success, 
                         f"Status: {response.status_code}" if not success else "")
            
            # Test health endpoint
            response = requests.get(f"{self.api_url}/health", timeout=10)
            success = response.status_code == 200
            self.log_test("API Health Endpoint", success, 
                         f"Status: {response.status_code}" if not success else "")
            
            return True
        except Exception as e:
            self.log_test("API Health Check", False, str(e))
            return False

    def test_user_registration(self):
        """Test user registration"""
        try:
            timestamp = int(time.time())
            user_data = {
                "email": f"test.user.{timestamp}@example.com",
                "password": "TestPassword123!",
                "name": f"Test User {timestamp}"
            }
            
            response = requests.post(f"{self.api_url}/auth/register", 
                                   json=user_data, timeout=10)
            
            if response.status_code == 200:
                data = response.json()
                if "user" in data and "token" in data:
                    self.token = data["token"]
                    self.user_data = data["user"]
                    self.log_test("User Registration", True)
                    return True
                else:
                    self.log_test("User Registration", False, "Missing user or token in response")
                    return False
            else:
                self.log_test("User Registration", False, 
                             f"Status: {response.status_code}, Response: {response.text}")
                return False
                
        except Exception as e:
            self.log_test("User Registration", False, str(e))
            return False

    def test_user_login(self):
        """Test user login with existing credentials"""
        if not self.user_data:
            self.log_test("User Login", False, "No user data from registration")
            return False
            
        try:
            login_data = {
                "email": self.user_data["email"],
                "password": "TestPassword123!"
            }
            
            response = requests.post(f"{self.api_url}/auth/login", 
                                   json=login_data, timeout=10)
            
            if response.status_code == 200:
                data = response.json()
                if "user" in data and "token" in data:
                    self.token = data["token"]  # Update token
                    self.log_test("User Login", True)
                    return True
                else:
                    self.log_test("User Login", False, "Missing user or token in response")
                    return False
            else:
                self.log_test("User Login", False, 
                             f"Status: {response.status_code}, Response: {response.text}")
                return False
                
        except Exception as e:
            self.log_test("User Login", False, str(e))
            return False

    def test_auth_me(self):
        """Test /auth/me endpoint"""
        if not self.token:
            self.log_test("Auth Me Endpoint", False, "No token available")
            return False
            
        try:
            headers = {"Authorization": f"Bearer {self.token}"}
            response = requests.get(f"{self.api_url}/auth/me", 
                                  headers=headers, timeout=10)
            
            if response.status_code == 200:
                data = response.json()
                if "user_id" in data and "email" in data and "name" in data:
                    self.log_test("Auth Me Endpoint", True)
                    return True
                else:
                    self.log_test("Auth Me Endpoint", False, "Missing required user fields")
                    return False
            else:
                self.log_test("Auth Me Endpoint", False, 
                             f"Status: {response.status_code}, Response: {response.text}")
                return False
                
        except Exception as e:
            self.log_test("Auth Me Endpoint", False, str(e))
            return False

    def test_create_class(self):
        """Test class creation"""
        if not self.token:
            self.log_test("Create Class", False, "No token available")
            return False
            
        try:
            class_data = {
                "name": f"Test Class {int(time.time())}",
                "graduation_year": 2024,
                "school_name": "Test High School",
                "description": "A test class for API testing"
            }
            
            headers = {"Authorization": f"Bearer {self.token}"}
            response = requests.post(f"{self.api_url}/classes", 
                                   json=class_data, headers=headers, timeout=10)
            
            if response.status_code == 200:
                data = response.json()
                if "class_id" in data and "join_code" in data:
                    self.class_data = data
                    self.log_test("Create Class", True)
                    return True
                else:
                    self.log_test("Create Class", False, "Missing class_id or join_code")
                    return False
            else:
                self.log_test("Create Class", False, 
                             f"Status: {response.status_code}, Response: {response.text}")
                return False
                
        except Exception as e:
            self.log_test("Create Class", False, str(e))
            return False

    def test_join_class(self):
        """Test joining a class with join code"""
        if not self.token or not hasattr(self, 'class_data'):
            self.log_test("Join Class", False, "No token or class data available")
            return False
            
        try:
            # Create a second user to test joining
            timestamp = int(time.time())
            user_data = {
                "email": f"test.joiner.{timestamp}@example.com",
                "password": "TestPassword123!",
                "name": f"Test Joiner {timestamp}"
            }
            
            # Register second user
            response = requests.post(f"{self.api_url}/auth/register", 
                                   json=user_data, timeout=10)
            
            if response.status_code != 200:
                self.log_test("Join Class", False, "Failed to create second user")
                return False
                
            joiner_token = response.json()["token"]
            
            # Join class with join code
            join_data = {"join_code": self.class_data["join_code"]}
            headers = {"Authorization": f"Bearer {joiner_token}"}
            response = requests.post(f"{self.api_url}/classes/join", 
                                   json=join_data, headers=headers, timeout=10)
            
            if response.status_code == 200:
                self.log_test("Join Class", True)
                return True
            else:
                self.log_test("Join Class", False, 
                             f"Status: {response.status_code}, Response: {response.text}")
                return False
                
        except Exception as e:
            self.log_test("Join Class", False, str(e))
            return False

    def test_get_classes(self):
        """Test getting user's classes"""
        if not self.token:
            self.log_test("Get Classes", False, "No token available")
            return False
            
        try:
            headers = {"Authorization": f"Bearer {self.token}"}
            response = requests.get(f"{self.api_url}/classes", 
                                  headers=headers, timeout=10)
            
            if response.status_code == 200:
                data = response.json()
                if isinstance(data, list):
                    self.log_test("Get Classes", True)
                    return True
                else:
                    self.log_test("Get Classes", False, "Response is not a list")
                    return False
            else:
                self.log_test("Get Classes", False, 
                             f"Status: {response.status_code}, Response: {response.text}")
                return False
                
        except Exception as e:
            self.log_test("Get Classes", False, str(e))
            return False

    def test_get_class_members(self):
        """Test getting class members"""
        if not self.token or not hasattr(self, 'class_data'):
            self.log_test("Get Class Members", False, "No token or class data available")
            return False
            
        try:
            headers = {"Authorization": f"Bearer {self.token}"}
            class_id = self.class_data["class_id"]
            response = requests.get(f"{self.api_url}/classes/{class_id}/members", 
                                  headers=headers, timeout=10)
            
            if response.status_code == 200:
                data = response.json()
                if isinstance(data, list):
                    self.log_test("Get Class Members", True)
                    return True
                else:
                    self.log_test("Get Class Members", False, "Response is not a list")
                    return False
            else:
                self.log_test("Get Class Members", False, 
                             f"Status: {response.status_code}, Response: {response.text}")
                return False
                
        except Exception as e:
            self.log_test("Get Class Members", False, str(e))
            return False

    def test_bulletin_board_access(self):
        """Test accessing bulletin board"""
        if not self.token or not self.user_data:
            self.log_test("Bulletin Board Access", False, "No token or user data available")
            return False
            
        try:
            headers = {"Authorization": f"Bearer {self.token}"}
            user_id = self.user_data["user_id"]
            response = requests.get(f"{self.api_url}/boards/{user_id}", 
                                  headers=headers, timeout=10)
            
            if response.status_code == 200:
                data = response.json()
                if "board_owner" in data and "postits" in data and "photos" in data:
                    self.log_test("Bulletin Board Access", True)
                    return True
                else:
                    self.log_test("Bulletin Board Access", False, "Missing required board fields")
                    return False
            else:
                self.log_test("Bulletin Board Access", False, 
                             f"Status: {response.status_code}, Response: {response.text}")
                return False
                
        except Exception as e:
            self.log_test("Bulletin Board Access", False, str(e))
            return False

    def test_add_postit(self):
        """Test adding a post-it note"""
        if not self.token or not self.user_data:
            self.log_test("Add Post-it", False, "No token or user data available")
            return False
            
        try:
            postit_data = {
                "message": "This is a test post-it note!",
                "color": "yellow"
            }
            
            headers = {"Authorization": f"Bearer {self.token}"}
            user_id = self.user_data["user_id"]
            response = requests.post(f"{self.api_url}/boards/{user_id}/postits", 
                                   json=postit_data, headers=headers, timeout=10)
            
            if response.status_code == 200:
                data = response.json()
                if "postit_id" in data and "message" in data:
                    self.log_test("Add Post-it", True)
                    return True
                else:
                    self.log_test("Add Post-it", False, "Missing required postit fields")
                    return False
            else:
                self.log_test("Add Post-it", False, 
                             f"Status: {response.status_code}, Response: {response.text}")
                return False
                
        except Exception as e:
            self.log_test("Add Post-it", False, str(e))
            return False

    def test_protected_routes_without_auth(self):
        """Test that protected routes return 401 without authentication"""
        try:
            # Test /auth/me without token
            response = requests.get(f"{self.api_url}/auth/me", timeout=10)
            success = response.status_code == 401
            self.log_test("Protected Route Auth Check", success, 
                         f"Expected 401, got {response.status_code}" if not success else "")
            return success
                
        except Exception as e:
            self.log_test("Protected Route Auth Check", False, str(e))
            return False

    def run_all_tests(self):
        """Run all tests in sequence"""
        print("🚀 Starting Digital Yearbook API Tests")
        print("=" * 50)
        
        # Basic health checks
        if not self.test_health_check():
            print("❌ Health check failed, stopping tests")
            return False
            
        # Auth tests
        if not self.test_user_registration():
            print("❌ User registration failed, stopping tests")
            return False
            
        self.test_user_login()
        self.test_auth_me()
        
        # Class management tests
        self.test_create_class()
        self.test_join_class()
        self.test_get_classes()
        self.test_get_class_members()
        
        # Bulletin board tests
        self.test_bulletin_board_access()
        self.test_add_postit()
        
        # Security tests
        self.test_protected_routes_without_auth()
        
        # Print summary
        print("\n" + "=" * 50)
        print(f"📊 Test Results: {self.tests_passed}/{self.tests_run} passed")
        
        if self.tests_passed == self.tests_run:
            print("🎉 All tests passed!")
            return True
        else:
            print("⚠️  Some tests failed")
            return False

def main():
    tester = DigitalYearbookAPITester()
    success = tester.run_all_tests()
    
    # Save detailed results
    results = {
        "timestamp": datetime.now().isoformat(),
        "total_tests": tester.tests_run,
        "passed_tests": tester.tests_passed,
        "success_rate": f"{(tester.tests_passed/tester.tests_run*100):.1f}%" if tester.tests_run > 0 else "0%",
        "test_details": tester.test_results
    }
    
    with open("/app/backend_test_results.json", "w") as f:
        json.dump(results, f, indent=2)
    
    return 0 if success else 1

if __name__ == "__main__":
    sys.exit(main())