let player = null;
let isPlayerReady = false;
let isPlaying = false;
let isRepeat = false;
let progressInterval = null;
let tickCount = 0;

// Key lưu trữ trong localStorage
const STORAGE_KEY = 'yt_player_state';
const LIKED_KEY = 'yt_liked_songs';

// 1. Tối ưu Regex hỗ trợ đầy đủ mọi dạng link (PC, Mobile, Shorts, youtu.be)
function getYouTubeVideoId(url) {
  if (!url) return null;
  const regExp = /^.*(?:youtu\.be\/|v\/|u\/\w\/|embed\/|shorts\/|watch\?v=|&v=)([^#&?]*).*/;
  const match = url.trim().match(regExp);
  return (match && match[1].length === 11) ? match[1] : null;
}

// Đọc/Ghi localStorage an toàn (tránh lỗi ở chế độ ẩn danh hoặc dữ liệu lỗi)
function getSavedState() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY));
  } catch {
    return null;
  }
}

function getLikedSongs() {
  try {
    return JSON.parse(localStorage.getItem(LIKED_KEY)) || {};
  } catch {
    return {};
  }
}

// 2. Lưu trạng thái hiện tại vào LocalStorage
function savePlayerState(overrideData = {}) {
  let videoId = overrideData.videoId || null;

  if (!videoId && player && typeof player.getVideoData === 'function') {
    const videoData = player.getVideoData();
    videoId = videoData ? videoData.video_id : null;
  }

  if (!videoId) {
    const prev = getSavedState();
    videoId = prev ? prev.videoId : null;
  }

  if (videoId) {
    const currentTime =
      overrideData.currentTime !== undefined
        ? overrideData.currentTime
        : (player && typeof player.getCurrentTime === 'function' ? player.getCurrentTime() : 0);

    const duration =
      player && typeof player.getDuration === 'function' ? player.getDuration() : 0;

    const state = {
      videoId: videoId,
      currentTime: currentTime || 0,
      duration: duration || 0,
      isPlaying: overrideData.isPlaying !== undefined ? overrideData.isPlaying : isPlaying,
      title: overrideData.title || document.getElementById('song-title')?.textContent || 'YouTube Audio Track',
      artist: overrideData.artist || document.getElementById('song-artist')?.textContent || `ID: ${videoId}`
    };

    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      // Bỏ qua nếu trình duyệt chặn localStorage
    }
  }
}

// Tự động lấy tên bài hát & tên kênh thật từ YouTube (không cần API key)
async function fetchVideoMetadata(videoId) {
  try {
    const res = await fetch(
      `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${videoId}&format=json`
    );
    if (!res.ok) return null;
    const data = await res.json();
    return {
      title: data.title || 'YouTube Audio Track',
      artist: data.author_name || 'YouTube'
    };
  } catch {
    return null;
  }
}

// 3. Xử lý trạng thái Player
function onPlayerStateChange(event) {
  const playPauseBtn = document.getElementById('play-pause-btn');

  if (event.data === YT.PlayerState.PLAYING) {
    isPlaying = true;
    if (playPauseBtn) playPauseBtn.textContent = '⏸';

    // Cập nhật tên bài hát nếu YouTube trả về dữ liệu mới hơn
    if (player && typeof player.getVideoData === 'function') {
      const data = player.getVideoData();
      if (data && data.title) {
        updateUI(data.video_id, data.title, data.author || 'YouTube');
      }
    }

    startProgressBar();
  } else if (event.data === YT.PlayerState.BUFFERING) {
    if (playPauseBtn) playPauseBtn.textContent = '⏳';
  } else if (event.data === YT.PlayerState.PAUSED) {
    isPlaying = false;
    if (playPauseBtn) playPauseBtn.textContent = '▶';
    clearInterval(progressInterval);
  } else if (event.data === YT.PlayerState.ENDED) {
    isPlaying = false;
    clearInterval(progressInterval);

    if (isRepeat && player) {
      player.seekTo(0, true);
      player.playVideo();
      return;
    }

    if (playPauseBtn) playPauseBtn.textContent = '▶';
    const progressBar = document.getElementById('progress-bar');
    if (progressBar) progressBar.style.width = '100%';
  }

  savePlayerState();
}

// 4. Khởi tạo YouTube Player API (Tối ưu cho Mobile & PC)
function initYouTubePlayer() {
  if (player) return;

  // Quan trọng: Gỡ display:none ở HTML và ẩn an toàn để iPhone/Android vẫn phát được nhạc
  const container = document.getElementById('yt-player-container');
  if (container) {
    container.style.display = 'block';
    container.style.position = 'fixed';
    container.style.width = '200px';
    container.style.height = '200px';
    container.style.top = '-9999px';
    container.style.left = '-9999px';
    container.style.opacity = '0';
    container.style.pointerEvents = 'none';
  }

  player = new YT.Player('yt-player-container', {
    height: '200',
    width: '200',
    playerVars: {
      autoplay: 0,
      controls: 0,
      playsinline: 1, // Bắt buộc để iOS không bật full-screen video
      rel: 0
    },
    events: {
      onReady: onPlayerReady,
      onStateChange: onPlayerStateChange,
      onError: () => {
        isPlaying = false;
        const playPauseBtn = document.getElementById('play-pause-btn');
        if (playPauseBtn) playPauseBtn.textContent = '▶';
        const songTitle = document.getElementById('song-title');
        if (songTitle) songTitle.textContent = 'Không thể phát video này';
      }
    }
  });
}

// Đăng ký callback toàn cục & xử lý trường hợp YT API đã tải xong trước đó
window.onYouTubeIframeAPIReady = initYouTubePlayer;

function onPlayerReady() {
  isPlayerReady = true;

  // Khôi phục bài hát từ LocalStorage nếu có
  const savedState = getSavedState();
  if (savedState && savedState.videoId) {
    updateUI(savedState.videoId, savedState.title, savedState.artist);

    // Hiển thị lại vị trí thanh tiến trình đã lưu
    if (savedState.duration > 0) {
      const progressBar = document.getElementById('progress-bar');
      if (progressBar) {
        progressBar.style.width = `${(savedState.currentTime / savedState.duration) * 100}%`;
      }
    }

    // Nạp lại video tại thời gian cũ
    player.cueVideoById({
      videoId: savedState.videoId,
      startSeconds: savedState.currentTime || 0
    });

    // Thử tự phát lại nếu trước đó đang phát (trình duyệt PC/Mobile có thể yêu cầu chạm lại 1 lần)
    if (savedState.isPlaying) {
      player.playVideo();
    }
  }
}

// 5. Cập nhật giao diện UI & trạng thái nút Like
function updateUI(videoId, title, artist) {
  const songTitle = document.getElementById('song-title');
  const songArtist = document.getElementById('song-artist');
  const songCover = document.getElementById('song-cover');
  const likeBtn = document.getElementById('like-btn');

  if (songCover && videoId) {
    songCover.src = `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`;
  }
  if (songTitle) songTitle.textContent = title || 'YouTube Audio Track';
  if (songArtist) songArtist.textContent = artist || `ID: ${videoId}`;

  if (likeBtn && videoId) {
    const likedSongs = getLikedSongs();
    likeBtn.classList.toggle('liked', Boolean(likedSongs[videoId]));
  }
}

// 6. Cập nhật thanh tiến trình (0.5s) & lưu LocalStorage mỗi 2 giây
function startProgressBar() {
  clearInterval(progressInterval);
  const progressBar = document.getElementById('progress-bar');
  tickCount = 0;

  progressInterval = setInterval(() => {
    if (player && typeof player.getCurrentTime === 'function' && typeof player.getDuration === 'function') {
      const currentTime = player.getCurrentTime();
      const duration = player.getDuration();

      if (duration > 0 && progressBar) {
        const pct = Math.min(100, (currentTime / duration) * 100);
        progressBar.style.width = pct + '%';
      }

      // Lưu mỗi 2 giây (4 lần x 500ms) để tối ưu hiệu năng trên điện thoại
      tickCount++;
      if (tickCount % 4 === 0) {
        savePlayerState();
      }
    }
  }, 500);
}

// 7. Lắng nghe sự kiện DOM
document.addEventListener('DOMContentLoaded', () => {
  // Nếu YouTube API đã load xong trước DOMContentLoaded thì khởi tạo luôn
  if (window.YT && window.YT.Player && !player) {
    initYouTubePlayer();
  }

  const urlInput = document.getElementById('yt-url-input');
  const loadBtn = document.getElementById('load-yt-btn');
  const playPauseBtn = document.getElementById('play-pause-btn');
  const prevBtn = document.getElementById('prev-btn');
  const nextBtn = document.getElementById('next-btn');
  const likeBtn = document.getElementById('like-btn');
  const progressContainer = document.querySelector('.progress-bar-container');

  // Lấy nút Repeat (nút thứ 5 trong .player-controls nếu chưa có id)
  const ctrlButtons = document.querySelectorAll('.player-controls .ctrl-btn');
  const repeatBtn = document.getElementById('repeat-btn') || ctrlButtons[4];

  // Hàm nạp và phát bài hát mới
  async function handleLoadSong() {
    const url = urlInput ? urlInput.value.trim() : '';
    const videoId = getYouTubeVideoId(url);

    if (!videoId) {
      alert('Đường link YouTube không hợp lệ. Vui lòng kiểm tra lại!');
      return;
    }

    if (!isPlayerReady || !player) {
      alert('Hệ thống phát YouTube đang khởi động. Vui lòng bấm lại sau 1 giây!');
      return;
    }

    // Gọi loadVideoById NGAY trong sự kiện click (bắt buộc để điện thoại cho phép phát tiếng)
    player.loadVideoById(videoId);
    if (playPauseBtn) playPauseBtn.textContent = '⏳';

    updateUI(videoId, 'Đang tải tên bài hát...', 'YouTube');
    const progressBar = document.getElementById('progress-bar');
    if (progressBar) progressBar.style.width = '0%';

    // Lấy tên bài hát & kênh thật song song
    const meta = await fetchVideoMetadata(videoId);
    const title = meta ? meta.title : 'YouTube Audio Track';
    const artist = meta ? meta.artist : `ID: ${videoId}`;

    updateUI(videoId, title, artist);
    savePlayerState({
      videoId,
      currentTime: 0,
      isPlaying: true,
      title,
      artist
    });
  }

  // Bấm nút "Phát nhạc" hoặc nhấn Enter
  if (loadBtn) loadBtn.addEventListener('click', handleLoadSong);
  if (urlInput) {
    urlInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        handleLoadSong();
      }
    });
  }

  // Nút Play / Pause
  if (playPauseBtn) {
    playPauseBtn.addEventListener('click', () => {
      if (!isPlayerReady || !player) return;

      const saved = getSavedState();
      const videoData = typeof player.getVideoData === 'function' ? player.getVideoData() : null;
      if ((!videoData || !videoData.video_id) && (!saved || !saved.videoId)) {
        alert('Hãy dán link YouTube và bấm "Phát nhạc" trước nhé!');
        if (urlInput) urlInput.focus();
        return;
      }

      if (isPlaying) {
        player.pauseVideo();
      } else {
        player.playVideo();
      }
    });
  }

  // Nút lùi 10 giây (⏮) & tua tới 10 giây (⏭)
  if (prevBtn) {
    prevBtn.addEventListener('click', () => {
      if (!isPlayerReady || !player) return;
      const current = player.getCurrentTime ? player.getCurrentTime() : 0;
      player.seekTo(Math.max(0, current - 10), true);
      savePlayerState();
    });
  }

  if (nextBtn) {
    nextBtn.addEventListener('click', () => {
      if (!isPlayerReady || !player) return;
      const current = player.getCurrentTime ? player.getCurrentTime() : 0;
      const duration = player.getDuration ? player.getDuration() : 0;
      if (duration > 0) {
        player.seekTo(Math.min(duration, current + 10), true);
        savePlayerState();
      }
    });
  }

  // Nút lặp lại bài hát (🔁)
  if (repeatBtn) {
    repeatBtn.addEventListener('click', () => {
      isRepeat = !isRepeat;
      repeatBtn.classList.toggle('active', isRepeat);
      repeatBtn.style.opacity = isRepeat ? '1' : '0.6';
    });
  }

  // Chạm / Click vào thanh tiến trình để tua (hỗ trợ cả chuột PC & chạm tay Mobile)
  if (progressContainer) {
    progressContainer.addEventListener('click', (e) => {
      if (!isPlayerReady || !player || typeof player.getDuration !== 'function') return;
      const duration = player.getDuration();
      if (duration <= 0) return;

      const rect = progressContainer.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      const newTime = ratio * duration;

      player.seekTo(newTime, true);
      const progressBar = document.getElementById('progress-bar');
      if (progressBar) progressBar.style.width = `${ratio * 100}%`;
      savePlayerState({ currentTime: newTime });
    });
  }

  // Nút Like (lưu theo từng bài hát)
  if (likeBtn) {
    likeBtn.addEventListener('click', () => {
      const isNowLiked = likeBtn.classList.toggle('liked');
      const saved = getSavedState();
      if (saved && saved.videoId) {
        const likedSongs = getLikedSongs();
        likedSongs[saved.videoId] = isNowLiked;
        try {
          localStorage.setItem(LIKED_KEY, JSON.stringify(likedSongs));
        } catch (e) {}
      }
    });
  }
});

// 8. Lưu vị trí chính xác khi người dùng rời trang / chuyển tab trên điện thoại
window.addEventListener('pagehide', () => savePlayerState());
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') savePlayerState();
});