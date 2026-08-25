import urllib.request
import zipfile
import re
import os

print('Fetching releases...')
url = 'https://windows.php.net/downloads/releases/'
html = urllib.request.urlopen(url).read().decode('utf-8')
match = re.search(r'href="(php-8\.[23]\.[0-9]+-nts-Win32-vs16-x64\.zip)"', html)
if match:
    filename = match.group(1)
    download_url = url + filename
    print(f'Downloading {filename}...')
    urllib.request.urlretrieve(download_url, 'php.zip')
    print('Extracting...')
    with zipfile.ZipFile('php.zip', 'r') as zip_ref:
        zip_ref.extractall('php')
    print('PHP installed at php/php.exe')
else:
    print('Could not find PHP zip link')
