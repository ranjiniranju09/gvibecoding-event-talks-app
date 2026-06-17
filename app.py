import time
import urllib.request
import xml.etree.ElementTree as ET
import re
import logging
from flask import Flask, jsonify, render_template

# Set up logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

app = Flask(__name__)

# In-memory cache to prevent hitting Google's feeds too frequently
FEED_URL = "https://docs.cloud.google.com/feeds/bigquery-release-notes.xml"
CACHE_EXPIRY_SECONDS = 600  # 10 minutes cache
cache = {
    "data": None,
    "last_fetched": 0
}

def fetch_and_parse_feed(force_refresh=False):
    now = time.time()
    # Return cache if valid and refresh not forced
    if not force_refresh and cache["data"] is not None and (now - cache["last_fetched"]) < CACHE_EXPIRY_SECONDS:
        logger.info("Returning cached feed data")
        return cache["data"], False

    logger.info(f"Fetching fresh feed data from: {FEED_URL}")
    try:
        req = urllib.request.Request(
            FEED_URL, 
            headers={'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'}
        )
        with urllib.request.urlopen(req, timeout=10) as response:
            xml_data = response.read()
            
        root = ET.fromstring(xml_data)
        namespaces = {'atom': 'http://www.w3.org/2005/Atom'}
        
        entries = []
        for entry in root.findall('atom:entry', namespaces):
            title = entry.find('atom:title', namespaces)
            date_str = title.text.strip() if title is not None else "Unknown Date"
            
            updated = entry.find('atom:updated', namespaces)
            updated_str = updated.text.strip() if updated is not None else ""
            
            link_elem = entry.find('atom:link[@rel="alternate"]', namespaces)
            link = link_elem.attrib.get('href') if link_elem is not None else ""
            
            content_elem = entry.find('atom:content', namespaces)
            content_html = content_elem.text if content_elem is not None else ""
            
            # Split content by <h3> tags to extract individual updates
            parts = re.split(r'<h3>(.*?)</h3>', content_html)
            updates = []
            
            # We construct unique IDs for each update to allow selection and deep linking
            if len(parts) > 1:
                update_index = 0
                for i in range(1, len(parts), 2):
                    update_type = parts[i].strip()
                    update_body = parts[i+1].strip() if i+1 < len(parts) else ""
                    
                    # Clean up body a little bit if needed, but let client render it.
                    # Create a deterministic ID for this specific sub-update
                    # format: date_index (e.g. 2026-06-16_0)
                    sanitized_date = date_str.replace(" ", "_").replace(",", "").lower()
                    update_id = f"{sanitized_date}_{update_index}"
                    
                    updates.append({
                        'id': update_id,
                        'type': update_type,
                        'body': update_body
                    })
                    update_index += 1
            else:
                sanitized_date = date_str.replace(" ", "_").replace(",", "").lower()
                updates.append({
                    'id': f"{sanitized_date}_0",
                    'type': 'General',
                    'body': content_html.strip()
                })
                
            entries.append({
                'date': date_str,
                'updated': updated_str,
                'link': link,
                'updates': updates
            })
            
        cache["data"] = entries
        cache["last_fetched"] = now
        return entries, True
    except Exception as e:
        logger.error(f"Error fetching or parsing feed: {str(e)}")
        # If fetch fails but we have cached data, fall back to cache
        if cache["data"] is not None:
            logger.info("Falling back to cached data after fetch failure")
            return cache["data"], False
        raise e

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/api/release-notes')
def get_release_notes():
    try:
        # Check query param for forcing refresh
        # (e.g. /api/release-notes?refresh=true)
        import flask
        force_refresh = flask.request.args.get('refresh', 'false').lower() == 'true'
        
        notes, did_fetch = fetch_and_parse_feed(force_refresh=force_refresh)
        return jsonify({
            'success': True,
            'fetched_fresh': did_fetch,
            'last_updated': time.strftime('%Y-%m-%d %H:%M:%S', time.localtime(cache['last_fetched'])),
            'data': notes
        })
    except Exception as e:
        return jsonify({
            'success': False,
            'error': str(e)
        }), 500

if __name__ == '__main__':
    app.run(debug=True, port=8080)
