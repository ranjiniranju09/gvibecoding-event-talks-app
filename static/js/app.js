document.addEventListener('DOMContentLoaded', () => {
  // Application State
  let releaseNotes = [];
  let filteredNotes = [];
  let currentSearch = '';
  let currentTypeFilter = 'all';
  let activeTweetData = null; // Stores currently selected update details
  
  // DOM Elements
  const btnRefresh = document.getElementById('btn-refresh');
  const refreshIcon = document.getElementById('refresh-icon');
  const statusText = document.getElementById('status-text');
  const statusDot = document.getElementById('status-dot');
  
  const searchInput = document.getElementById('search-input');
  const btnClearSearch = document.getElementById('btn-clear-search');
  
  const filterTags = document.querySelectorAll('.filter-tag');
  
  const feedLoading = document.getElementById('feed-loading');
  const feedError = document.getElementById('feed-error');
  const feedEmpty = document.getElementById('feed-empty');
  const feedList = document.getElementById('feed-list');
  const errorMessage = document.getElementById('error-message');
  const btnRetry = document.getElementById('btn-retry');
  const btnResetFilters = document.getElementById('btn-reset-filters');
  
  // Dialog Elements
  const tweetDialog = document.getElementById('tweet-dialog');
  const btnDialogClose = document.getElementById('btn-dialog-close');
  const styleBtns = document.querySelectorAll('.style-btn');
  const tweetTextarea = document.getElementById('tweet-textarea');
  const tweetPreviewText = document.getElementById('tweet-preview-text');
  const charCounter = document.getElementById('char-counter');
  const charProgressRing = document.getElementById('char-progress-ring');
  const btnCopyTweet = document.getElementById('btn-copy-tweet');
  const btnShareTweet = document.getElementById('btn-share-tweet');

  // Circumerence calculations for character progress ring
  const ringRadius = charProgressRing.r.baseVal.value;
  const ringCircumference = 2 * Math.PI * ringRadius;
  charProgressRing.style.strokeDasharray = `${ringCircumference} ${ringCircumference}`;
  charProgressRing.style.strokeDashoffset = ringCircumference;

  // Initialize
  fetchReleaseNotes();

  // Event Listeners
  btnRefresh.addEventListener('click', () => fetchReleaseNotes(true));
  btnRetry.addEventListener('click', () => fetchReleaseNotes(true));
  btnResetFilters.addEventListener('click', resetFilters);
  
  // Search handling
  searchInput.addEventListener('input', (e) => {
    currentSearch = e.target.value.trim().toLowerCase();
    btnClearSearch.style.display = currentSearch ? 'flex' : 'none';
    applyFilters();
  });
  
  btnClearSearch.addEventListener('click', () => {
    searchInput.value = '';
    currentSearch = '';
    btnClearSearch.style.display = 'none';
    searchInput.focus();
    applyFilters();
  });

  // Filter tag handling
  filterTags.forEach(tag => {
    tag.addEventListener('click', () => {
      filterTags.forEach(t => t.classList.remove('active'));
      tag.classList.add('active');
      currentTypeFilter = tag.dataset.type;
      applyFilters();
    });
  });

  // Dialog Fallback for click dismissals (Backdrop click) on non-supporting browsers (like Safari)
  if (!('closedBy' in HTMLDialogElement.prototype)) {
    tweetDialog.addEventListener('click', (event) => {
      if (event.target !== tweetDialog) return;
      
      const rect = tweetDialog.getBoundingClientRect();
      const isDialogContent = (
        rect.top <= event.clientY &&
        event.clientY <= rect.top + rect.height &&
        rect.left <= event.clientX &&
        event.clientX <= rect.left + rect.width
      );
      
      if (!isDialogContent) {
        tweetDialog.close();
      }
    });
  }

  // Textarea typing changes
  tweetTextarea.addEventListener('input', () => {
    updateTweetState(tweetTextarea.value);
  });

  // Tweet Template selector
  styleBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      styleBtns.forEach(b => {
        b.classList.remove('active');
        b.setAttribute('aria-checked', 'false');
      });
      btn.classList.add('active');
      btn.setAttribute('aria-checked', 'true');
      
      const style = btn.dataset.style;
      const draftText = generateDraftText(style, activeTweetData);
      tweetTextarea.value = draftText;
      updateTweetState(draftText);
    });
  });

  // Copy Draft button
  btnCopyTweet.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(tweetTextarea.value);
      
      // Temporary button state change to show success feedback
      const originalHTML = btnCopyTweet.innerHTML;
      btnCopyTweet.innerHTML = '<i class="fa-solid fa-check"></i> <span>Copied!</span>';
      btnCopyTweet.style.borderColor = 'var(--color-feature)';
      btnCopyTweet.style.color = 'var(--color-feature)';
      
      setTimeout(() => {
        btnCopyTweet.innerHTML = originalHTML;
        btnCopyTweet.style.borderColor = '';
        btnCopyTweet.style.color = '';
      }, 2000);
    } catch (err) {
      console.error('Failed to copy text: ', err);
    }
  });

  // Share to X button
  btnShareTweet.addEventListener('click', () => {
    const text = tweetTextarea.value;
    const url = `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  });

  // Core functions
  async function fetchReleaseNotes(force = false) {
    showState('loading');
    btnRefresh.classList.add('spinning');
    btnRefresh.disabled = true;
    statusDot.className = 'status-dot pulsing';
    statusText.textContent = 'Fetching feed...';
    
    try {
      const response = await fetch(`/api/release-notes?refresh=${force}`);
      const result = await response.json();
      
      if (result.success) {
        releaseNotes = result.data;
        updateLastFetchedStatus(result.last_updated, result.fetched_fresh);
        calculateStatistics();
        applyFilters();
      } else {
        throw new Error(result.error || 'Failed to fetch release notes');
      }
    } catch (err) {
      console.error('Fetch error:', err);
      errorMessage.textContent = err.message || 'The release notes feed could not be retrieved. Please check your network connection.';
      statusDot.className = 'status-dot error';
      statusText.textContent = 'Connection error';
      showState('error');
    } finally {
      btnRefresh.classList.remove('spinning');
      btnRefresh.disabled = false;
    }
  }

  function updateLastFetchedStatus(timeString, wasFresh) {
    statusDot.className = 'status-dot';
    statusText.textContent = `Feed synced: ${timeString}`;
  }

  function showState(state) {
    feedLoading.style.display = state === 'loading' ? 'flex' : 'none';
    feedError.style.display = state === 'error' ? 'flex' : 'none';
    feedEmpty.style.display = state === 'empty' ? 'flex' : 'none';
    feedList.style.display = state === 'success' ? 'flex' : 'none';
  }

  function resetFilters() {
    searchInput.value = '';
    currentSearch = '';
    btnClearSearch.style.display = 'none';
    
    filterTags.forEach(t => t.classList.remove('active'));
    document.getElementById('filter-all').classList.add('active');
    currentTypeFilter = 'all';
    
    applyFilters();
  }

  // Group notes processing
  function calculateStatistics() {
    let total = 0;
    let features = 0;
    let announcements = 0;
    let issues = 0;
    let deprecations = 0;

    releaseNotes.forEach(day => {
      day.updates.forEach(up => {
        total++;
        const type = up.type.toLowerCase();
        if (type.includes('feature')) features++;
        else if (type.includes('announce')) announcements++;
        else if (type.includes('issue')) issues++;
        else if (type.includes('deprecat')) deprecations++;
      });
    });

    document.getElementById('count-all').textContent = total;
    document.getElementById('count-feature').textContent = features;
    document.getElementById('count-announcement').textContent = announcements;
    document.getElementById('count-issue').textContent = issues;
    document.getElementById('count-deprecation').textContent = deprecations;
  }

  function applyFilters() {
    filteredNotes = [];
    
    releaseNotes.forEach(day => {
      const matchingUpdates = day.updates.filter(up => {
        // 1. Check type filter
        let matchesType = false;
        const type = up.type.toLowerCase();
        
        if (currentTypeFilter === 'all') {
          matchesType = true;
        } else if (currentTypeFilter === 'feature' && type.includes('feature')) {
          matchesType = true;
        } else if (currentTypeFilter === 'announcement' && type.includes('announce')) {
          matchesType = true;
        } else if (currentTypeFilter === 'issue' && type.includes('issue')) {
          matchesType = true;
        } else if (currentTypeFilter === 'deprecation' && type.includes('deprecat')) {
          matchesType = true;
        }
        
        if (!matchesType) return false;
        
        // 2. Check search term
        if (!currentSearch) return true;
        
        const bodyText = stripHtml(up.body).toLowerCase();
        const typeText = up.type.toLowerCase();
        const dateText = day.date.toLowerCase();
        
        return bodyText.includes(currentSearch) || 
               typeText.includes(currentSearch) || 
               dateText.includes(currentSearch);
      });
      
      if (matchingUpdates.length > 0) {
        filteredNotes.push({
          ...day,
          updates: matchingUpdates
        });
      }
    });
    
    renderFeed();
  }

  function renderFeed() {
    if (filteredNotes.length === 0) {
      showState('empty');
      return;
    }
    
    feedList.innerHTML = '';
    
    filteredNotes.forEach(day => {
      const dateGroup = document.createElement('article');
      dateGroup.className = 'date-group';
      
      const dateHeader = document.createElement('div');
      dateHeader.className = 'date-header';
      dateHeader.innerHTML = `
        <div class="date-badge">
          <i class="fa-regular fa-calendar-days"></i>
          <h2>${day.date}</h2>
        </div>
      `;
      
      const updatesList = document.createElement('div');
      updatesList.className = 'updates-list';
      
      day.updates.forEach(up => {
        const updateCard = document.createElement('section');
        updateCard.className = 'update-card';
        updateCard.setAttribute('id', `update-${up.id}`);
        
        const badgeClass = getBadgeClass(up.type);
        const iconClass = getBadgeIcon(up.type);
        
        updateCard.innerHTML = `
          <div class="card-header-row">
            <span class="type-badge ${badgeClass}">
              <i class="${iconClass}"></i> ${up.type}
            </span>
            <button class="btn-tweet-action" data-id="${up.id}" aria-label="Tweet about this update">
              <i class="fa-brands fa-x-twitter"></i> Tweet Update
            </button>
          </div>
          <div class="card-body">
            ${up.body}
          </div>
        `;
        
        // Connect the specific tweet button click
        const tweetBtn = updateCard.querySelector('.btn-tweet-action');
        tweetBtn.addEventListener('click', () => {
          openTweetDraftDialog(day, up);
        });
        
        updatesList.appendChild(updateCard);
      });
      
      dateGroup.appendChild(dateHeader);
      dateGroup.appendChild(updatesList);
      feedList.appendChild(dateGroup);
    });
    
    showState('success');
  }

  function getBadgeClass(type) {
    const t = type.toLowerCase();
    if (t.includes('feature')) return 'feature';
    if (t.includes('announce')) return 'announcement';
    if (t.includes('issue')) return 'issue';
    if (t.includes('deprecat')) return 'deprecation';
    return 'general';
  }

  function getBadgeIcon(type) {
    const t = type.toLowerCase();
    if (t.includes('feature')) return 'fa-solid fa-wand-magic-sparkles';
    if (t.includes('announce')) return 'fa-solid fa-bullhorn';
    if (t.includes('issue')) return 'fa-solid fa-circle-exclamation';
    if (t.includes('deprecat')) return 'fa-solid fa-ban';
    return 'fa-solid fa-circle-info';
  }

  function stripHtml(html) {
    const tempDiv = document.createElement('div');
    tempDiv.innerHTML = html;
    return tempDiv.textContent || tempDiv.innerText || '';
  }

  // Dialog & Tweet Drafting
  function openTweetDraftDialog(day, update) {
    // Record current active details
    activeTweetData = {
      date: day.date,
      link: day.link || 'https://docs.cloud.google.com/bigquery/docs/release-notes',
      type: update.type,
      rawBody: update.body,
      plainText: stripHtml(update.body).replace(/\s+/g, ' ').trim()
    };

    // Default to 'short' template
    styleBtns.forEach(b => {
      if (b.dataset.style === 'short') {
        b.classList.add('active');
        b.setAttribute('aria-checked', 'true');
      } else {
        b.classList.remove('active');
        b.setAttribute('aria-checked', 'false');
      }
    });

    const draftText = generateDraftText('short', activeTweetData);
    tweetTextarea.value = draftText;
    updateTweetState(draftText);

    // Open Modal
    tweetDialog.showModal();
  }

  function generateDraftText(style, data) {
    if (!data) return '';
    
    // Extract key headline/sentence (take first sentence or up to character boundaries)
    let summary = data.plainText;
    const sentenceEnd = summary.indexOf('. ');
    if (sentenceEnd !== -1 && sentenceEnd < 120) {
      summary = summary.substring(0, sentenceEnd + 1);
    } else {
      if (summary.length > 130) {
        summary = summary.substring(0, 125) + '...';
      }
    }
    
    switch(style) {
      case 'detail':
        return `BigQuery ${data.type} (${data.date}):\n\n📢 ${summary}\n\nRead details here: ${data.link}\n#BigQuery #GCP`;
        
      case 'hype':
        const rocketEmoji = data.type.toLowerCase().includes('feature') ? '🚀 New Feature!' : '📢 Attention!';
        return `${rocketEmoji} BigQuery release update:\n\n${summary}\n\n🔗 Details: ${data.link}\n#GCP #Cloud #BigQuery #DataAnalytics`;
        
      case 'short':
      default:
        // Fits very easily into a small tweet
        return `BigQuery Update: [${data.type}] ${summary} ${data.link}`;
    }
  }

  function updateTweetState(text) {
    const textLength = text.length;
    const maxChars = 280;
    
    // Update live preview block
    tweetPreviewText.textContent = text;
    // Format link styling in preview
    formatPreviewLinks();
    
    // Update character counts & labels
    charCounter.textContent = maxChars - textLength;
    
    // Animate circular progress ring
    const percentage = Math.min(textLength / maxChars, 1);
    const strokeOffset = ringCircumference - (percentage * ringCircumference);
    charProgressRing.style.strokeDashoffset = strokeOffset;

    // Progress color warning updates
    if (textLength >= maxChars) {
      charProgressRing.style.stroke = 'var(--color-issue)';
      charCounter.className = 'char-counter danger';
      btnShareTweet.disabled = true;
      btnShareTweet.style.opacity = '0.5';
    } else if (textLength >= maxChars - 20) {
      charProgressRing.style.stroke = 'var(--color-announcement)';
      charCounter.className = 'char-counter warning';
      btnShareTweet.disabled = false;
      btnShareTweet.style.opacity = '';
    } else {
      charProgressRing.style.stroke = 'var(--primary)';
      charCounter.className = 'char-counter';
      btnShareTweet.disabled = false;
      btnShareTweet.style.opacity = '';
    }
  }

  function formatPreviewLinks() {
    const text = tweetPreviewText.innerHTML;
    // Basic regex to wrap links in anchor tags for visual preview accuracy
    const urlPattern = /(https?:\/\/[^\s]+)/g;
    tweetPreviewText.innerHTML = text.replace(urlPattern, '<a href="$1" target="_blank">$1</a>');
  }
});
