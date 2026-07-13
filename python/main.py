import json

path = '../resources/master_merged.json'

def load_json(path):
  with open(path, 'r') as file:
    data = json.load(file)

  return data


def get_certificates_for_location(data: [], location):
  certificates_for_location = []



load_json()
