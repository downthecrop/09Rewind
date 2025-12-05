import json
import os
import requests
import time

# Path to the JSON file
file_path = 'username.json'
save_directory = 'player_saves'
requests_per_second = 100  # Rate limit
delay_between_requests = 1 / requests_per_second  # Delay in seconds

# Create the directory if it doesn't exist
os.makedirs(save_directory, exist_ok=True)

# Extract "username" values and download their saves
try:
    with open(file_path, 'r') as file:
        data = json.load(file)
        usernames = [item['username'] for item in data if 'username' in item]
        
        for username in usernames:
            url = f"http://api.2009scape.org:3000/hiscores/playerSkills/2/{username}"
            try:
                response = requests.get(url)
                response.raise_for_status()  # Check for HTTP request errors
                save_path = os.path.join(save_directory, f"{username}.json")
                
                with open(save_path, 'w') as save_file:
                    save_file.write(response.text)
                
                print(f"Downloaded save for {username} to {save_path}")
            except requests.RequestException as e:
                print(f"Failed to fetch save for {username}: {e}")
            
            # Rate limit
            time.sleep(delay_between_requests)
except FileNotFoundError:
    print(f"The file {file_path} does not exist.")
except json.JSONDecodeError as e:
    print(f"Error decoding JSON: {e}")
