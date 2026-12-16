(function (global) {
  const { TurfRegistry, TurfStore: S } = global;
  if (!TurfRegistry?.registerTab) {
    console.error('Rate Pitch requires TurfRegistry.registerTab.');
    return;
  }

  async function request(path, body) {
    const response = await fetch('/api/' + path, {
      method: body ? 'POST' : 'GET', headers: S.getAuthHeaders(),
      cache: 'no-store', body: JSON.stringify(body)
    });
    if (!response.headers.get('content-type')?.includes('application/json')) {
      throw new Error('Review service unavailable.');
    }
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Review request failed.');
    return data;
  }

  async function render(container) {
    const token = S.getState().auth?.token;
    container.innerHTML = '<section class="card" role="status">Loading pitches and completed bookings…</section>';
    const panel = container.firstElementChild;
    const current = () => panel.isConnected && S.getState().auth?.token === token;
    if (!token) {
      panel.textContent = 'Sign in to rate a pitch.';
      return;
    }
    let venues, bookings;
    try {
      const [turfs, eligible] = await Promise.all([request('turfs'), request('m1/review-eligible')]);
      if (!current()) return;
      bookings = eligible.bookings;
      venues = new Map(turfs.map(t => [t.id, t.name]));
      for (const booking of bookings) {
        if (!venues.has(booking.turfId)) venues.set(booking.turfId, booking.turfId);
      }
    } catch (err) {
      panel.textContent = err.message;
      return;
    }
    if (!venues.size) {
      panel.textContent = 'No pitches available.';
      return;
    }
    panel.removeAttribute('role');
    panel.innerHTML = `
      <div class="card-header">
        <h2 class="card-title">Rate Pitch</h2>
        <label class="field">Pitch<select class="select" data-turf></select></label>
      </div>
      <p data-feedback role="status"></p>
      <p data-empty class="muted">No completed bookings left to review for this pitch.</p>
      <form>
        <div style="display:grid;gap:14px">
          <label class="field">Completed booking<select class="select" name="bookingId" required></select></label>
          <div>
            <div class="kpi-label">Your rating</div>
            <div role="group" aria-label="Your rating">
              ${[1, 2, 3, 4, 5].map(n => `<button type="button" class="btn btn-ghost" data-star="${n}"
                style="font-size:26px;padding:6px" aria-label="${n} out of 5" aria-pressed="false">☆</button>`).join('')}
            </div>
          </div>
          <label class="field">Comment (optional)
            <textarea class="input" name="comment" rows="3" maxlength="1000" placeholder="How was the pitch?"></textarea>
          </label>
          <button type="submit" class="btn btn-primary" disabled>Submit Review</button>
        </div>
      </form>
      <h3>Recent reviews</h3>
      <div data-reviews role="status"></div>`;
    const turf = panel.querySelector('[data-turf]');
    const feedback = panel.querySelector('[data-feedback]');
    const reviews = panel.querySelector('[data-reviews]');
    const form = panel.querySelector('form');
    const bookingSelect = form.elements.bookingId;
    const stars = form.querySelectorAll('[data-star]');
    const submit = form.querySelector('[type="submit"]');
    let rating = 0;
    let revision = 0;
    const path = () => 'm1/turfs/' + encodeURIComponent(turf.value) + '/reviews';
    for (const [id, name] of venues) {
      const count = bookings.filter(b => b.turfId === id).length;
      turf.add(new Option(count ? name + ' · ' + count + ' to rate' : name, id));
    }
    if (bookings.length) turf.value = bookings[0].turfId;

    function setRating(value) {
      rating = value;
      stars.forEach(button => {
        const n = Number(button.dataset.star);
        button.textContent = n <= rating ? '★' : '☆';
        button.style.color = n <= rating ? 'var(--amber)' : '';
        button.setAttribute('aria-pressed', n === rating);
      });
      submit.disabled = !rating;
    }
    stars.forEach(button => {
      button.onclick = () => setRating(Number(button.dataset.star));
    });

    async function loadPitch() {
      const version = ++revision;
      const eligible = bookings.filter(b => b.turfId === turf.value);
      bookingSelect.replaceChildren(...eligible.map(b =>
        new Option(b.date + ' · ' + S.formatHour(b.hour) + ' · ' + b.id, b.id)));
      form.hidden = !eligible.length;
      panel.querySelector('[data-empty]').hidden = Boolean(eligible.length);
      form.elements.comment.value = '';
      setRating(0);
      reviews.textContent = 'Loading reviews…';
      try {
        const data = await request(path());
        if (!current() || version !== revision) return;
        if (!data.reviewCount) {
          reviews.textContent = 'No reviews yet for this pitch.';
          return;
        }
        reviews.textContent = '';
        const average = document.createElement('p');
        average.className = 'kpi-value';
        average.textContent = `★ ${data.averageRating} / 5 · ${data.reviewCount} review${data.reviewCount === 1 ? '' : 's'}`;
        reviews.append(average);
        for (const item of data.reviews) {
          const card = document.createElement('article');
          card.className = 'kpi-card';
          const heading = document.createElement('strong');
          heading.textContent = '★'.repeat(item.rating) + ' · ' + new Date(item.createdAt).toLocaleDateString('en-IN');
          const text = document.createElement('p');
          text.style.whiteSpace = 'pre-wrap';
          text.style.overflowWrap = 'anywhere';
          text.textContent = item.comment;
          card.append(heading, text);
          reviews.append(card);
        }
      } catch (err) {
        if (current() && version === revision) reviews.textContent = err.message;
      }
    }

    turf.onchange = () => {
      feedback.textContent = '';
      loadPitch();
    };
    form.onsubmit = async event => {
      event.preventDefault();
      if (!current() || submit.disabled || !bookingSelect.value) return;
      const bookingId = bookingSelect.value;
      const body = { bookingId, rating, comment: form.elements.comment.value };
      for (const field of form.elements) field.disabled = true;
      turf.disabled = true;
      feedback.textContent = 'Submitting review…';
      try {
        await request(path(), body);
        if (!current()) return;
        bookings = bookings.filter(b => b.id !== bookingId);
        const count = bookings.filter(b => b.turfId === turf.value).length;
        turf.selectedOptions[0].textContent = venues.get(turf.value) + (count ? ' · ' + count + ' to rate' : '');
        feedback.textContent = 'Review submitted. Thank you!';
        await loadPitch();
      } catch (err) {
        feedback.textContent = err.message;
      } finally {
        turf.disabled = false;
        for (const field of form.elements) field.disabled = false;
        submit.disabled = !rating;
      }
    };
    await loadPitch();
  }

  TurfRegistry.registerTab({ id: 'm1-f28-reviews', label: 'Rate Pitch', render });
})(window);
