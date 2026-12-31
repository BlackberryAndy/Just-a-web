let player = null;
let isPlayerReady = false;
let isPlaying = false;
let isLooping = false;
let currentVideoId = null;
let progressInterval = null;
let lastSaveTime = 0;

// Key lưu trữ trong localStorage
const STORAGE_KEY = 'yt_player_state';

// 1. Regex hỗ trợ đầy đủ mọi dạng link (watch, youtu.be, shorts, live, embed, music.youtube)
function getYouTubeVideoId(url) {
  if (!url) return null;
  const regExp = /(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|v\/|shorts\/|live\/)|music\.youtube\.com\/watch\?(?:.*&)?v=)([a-zA-Z0-9_-]{11})/;
  const match = url.match(regExp);
  return match ? match[1] : null;
}

// Đọc / Ghi localStorage an toàn (tránh crash nếu trình duyệt chặn hoặc JSON lỗi)
function getSavedState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (e) {
    return null;
  }
}

// 2. Lưu trạng thái hiện tại vào LocalStorage
function savePlayerState() {
  if (!isPlayerReady || !player || !currentVideoId) return;

  try {
    const videoData = typeof player.getVideoData === 'function' ? player.getVideoData() : null;
    const videoId = (videoData && videoData.video_id) ? videoData.video_id : currentVideoId;
    const duration = typeof player.getDuration === 'function' ? player.getDuration() : 0;
    const currentTime = typeof player.getCurrentTime === 'function' ? player.getCurrentTime() : 0;
    const likeBtn = document.getElementById('like-btn');

    if (videoId) {
      const state = {
        videoId: videoId,
        currentTime: currentTime,
        duration: duration,
        isPlaying: isPlaying,
        isLooping: isLooping,
        liked: likeBtn ? likeBtn.classList.contains('liked') : false,
        title: document.getElementById('song-title')?.textContent || "YouTube Audio Track",
        artist: document.getElementById('song-artist')?.textContent || `ID: ${videoId}`
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    }
  } catch (e) {
    // Bỏ qua nếu bộ nhớ trình duyệt bị đầy hoặc bị chặn
  }
}

// Đồng bộ tên bài hát & tác giả thật từ dữ liệu YouTube
function syncRealMetadata() {
  if (!isPlayerReady || !player || typeof player.getVideoData !== 'function') return;
  const videoData = player.getVideoData();
  if (videoData && videoData.video_id) {
    currentVideoId = videoData.video_id;
    const realTitle = videoData.title && videoData.title.trim() ? videoData.title : null;
    const realArtist = videoData.author && videoData.author.trim() ? videoData.author : null;

    if (realTitle || realArtist) {
      updateUI(
        currentVideoId,
        realTitle || document.getElementById('song-title')?.textContent,
        realArtist || `ID: ${currentVideoId}`
      );
      updateMediaSession(currentVideoId, realTitle, realArtist);
    }
  }
}

// Hiển thị thông tin bài hát lên trình điều khiển đa phương tiện của thiết bị (nếu hỗ trợ)
function updateMediaSession(videoId, title, artist) {
  if ('mediaSession' in navigator && videoId) {
    navigator.mediaSession.metadata = new MediaMetadata({
      title: title || 'YouTube Audio Track',
      artist: artist || 'YouTube',
      artwork: [
        { src: `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`, sizes: '480x360', type: 'image/jpeg' }
      ]
    });
  }
}

// 3. Xử lý trạng thái Player
function onPlayerStateChange(event) {
  const playPauseBtn = document.getElementById('play-pause-btn');
  const progressBar = document.getElementById('progress-bar');

  if (event.data === YT.PlayerState.PLAYING) {
    isPlaying = true;
    if (playPauseBtn) playPauseBtn.textContent = '⏸';
    syncRealMetadata();
    startProgressBar();
  } else if (event.data === YT.PlayerState.PAUSED) {
    isPlaying = false;
    if (playPauseBtn) playPauseBtn.textContent = '▶';
    clearInterval(progressInterval);
  } else if (event.data === YT.PlayerState.ENDED) {
    clearInterval(progressInterval);
    if (isLooping && currentVideoId) {
      player.seekTo(0, true);
      player.playVideo();
      return;
    }
    isPlaying = false;
    if (playPauseBtn) playPauseBtn.textContent = '▶';
    if (progressBar) progressBar.style.width = '100%';
  } else if (event.data === YT.PlayerState.CUED) {
    syncRealMetadata();
  }

  savePlayerState();
}

// Xử lý lỗi khi video bị chặn nhúng hoặc không tồn tại
function onPlayerError(event) {
  const playPauseBtn = document.getElementById('play-pause-btn');
  isPlaying = false;
  clearInterval(progressInterval);
  if (playPauseBtn) playPauseBtn.textContent = '▶';

  let msg = "Không thể phát video YouTube này.";
  if (event.data === 101 || event.data === 150) {
    msg = "Chủ sở hữu video này đã chặn phát nhúng trên trang web ngoài. Vui lòng thử link khác!";
  } else if (event.data === 100) {
    msg = "Video không tồn tại hoặc đang ở chế độ riêng tư!";
  }
  alert(msg);
}

// 4. Khởi tạo YouTube Player API
function initYouTubePlayer() {
  if (player) return; // Tránh khởi tạo 2 lần

  player = new YT.Player('yt-player-container', {
    height: '200',
    width: '200',
    playerVars: {
      'autoplay': 0,
      'controls': 0,
      'playsinline': 1, // Tránh tự bung toàn màn hình trên iPhone
      'rel': 0
    },
    events: {
      'onReady': onPlayerReady,
      'onStateChange': onPlayerStateChange,
      'onError': onPlayerError
    }
  });
}

// Gắn vào window để YouTube API gọi tự động
window.onYouTubeIframeAPIReady = initYouTubePlayer;

function onPlayerReady() {
  isPlayerReady = true;

  // Khôi phục bài hát từ LocalStorage nếu có
  const savedState = getSavedState();
  if (savedState && savedState.videoId) {
    currentVideoId = savedState.videoId;
    isLooping = Boolean(savedState.isLooping);

    updateUI(savedState.videoId, savedState.title, savedState.artist);

    // Khôi phục trạng thái nút Like & thanh tiến trình
    const likeBtn = document.getElementById('like-btn');
    if (likeBtn && savedState.liked) {
      likeBtn.classList.add('liked');
    }

    const progressBar = document.getElementById('progress-bar');
    if (progressBar && savedState.duration > 0 && savedState.currentTime > 0) {
      const pct = Math.min(100, (savedState.currentTime / savedState.duration) * 100);
      progressBar.style.width = pct + '%';
    }

    // Khôi phục giao diện nút lặp lại nếu đang bật
    updateLoopButtonUI();

    // Nạp lại video và tua tới thời gian cũ
    player.cueVideoById({
      videoId: savedState.videoId,
      startSeconds: savedState.currentTime || 0
    });

    // Nếu trước đó đang phát, thử tiếp tục phát (trình duyệt có thể chặn nếu chưa tương tác)
    if (savedState.isPlaying) {
      player.playVideo();
    }
  }
}

// 5. Cập nhật giao diện UI
function updateUI(videoId, title, artist) {
  const songTitle = document.getElementById('song-title');
  const songArtist = document.getElementById('song-artist');
  const songCover = document.getElementById('song-cover');

  if (songCover && videoId) {
    songCover.src = `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`;
  }
  if (songTitle) songTitle.textContent = title || "YouTube Audio Track";
  if (songArtist) songArtist.textContent = artist || `ID: ${videoId}`;
}

function updateLoopButtonUI() {
  const loopBtn = Array.from(document.querySelectorAll('.ctrl-btn')).find(btn => btn.textContent.includes('🔁'));
  if (loopBtn) {
    loopBtn.style.opacity = isLooping ? '1' : '0.6';
    loopBtn.style.transform = isLooping ? 'scale(1.15)' : 'scale(1)';
    loopBtn.title = isLooping ? 'Đang bật lặp lại' : 'Bật lặp lại';
  }
}

// 6. Cập nhật thanh tiến trình & lưu định kỳ mỗi 2 giây
function startProgressBar() {
  clearInterval(progressInterval);
  const progressBar = document.getElementById('progress-bar');

  progressInterval = setInterval(() => {
    if (isPlayerReady && player && typeof player.getCurrentTime === 'function' && typeof player.getDuration === 'function') {
      const currentTime = player.getCurrentTime();
      const duration = player.getDuration();

      if (duration > 0 && progressBar) {
        const pct = Math.min(100, (currentTime / duration) * 100);
        progressBar.style.width = pct + '%';
      }

      // Chỉ lưu mỗi 2 giây để tối ưu hiệu năng trình duyệt
      const now = Date.now();
      if (now - lastSaveTime >= 2000) {
        lastSaveTime = now;
        savePlayerState();
      }
    }
  }, 500);
}

// 7. Lắng nghe sự kiện DOM
document.addEventListener('DOMContentLoaded', () => {
  // Trường hợp YouTube API đã tải xong trước khi DOM sẵn sàng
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
  const loopBtn = Array.from(document.querySelectorAll('.ctrl-btn')).find(btn => btn.textContent.includes('🔁'));

  // Hàm xử lý nạp bài hát mới
  function handleLoadVideo() {
    if (!urlInput) return;
    const url = urlInput.value.trim();
    const videoId = getYouTubeVideoId(url);

    if (!videoId) {
      alert("Đường link YouTube không hợp lệ. Vui lòng kiểm tra lại!");
      return;
    }

    if (!isPlayerReady || !player) {
      alert("Hệ thống phát YouTube chưa sẵn sàng. Vui lòng đợi trong giây lát!");
      return;
    }

    currentVideoId = videoId;
    const tempTitle = "Đang tải thông tin bài hát...";
    const tempArtist = `ID: ${videoId}`;

    // Reset nút like cho bài mới & thanh tiến trình
    if (likeBtn) likeBtn.classList.remove('liked');
    const progressBar = document.getElementById('progress-bar');
    if (progressBar) progressBar.style.width = '0%';

    // Phát video mới từ đầu
    player.loadVideoById(videoId);
    isPlaying = true;
    if (playPauseBtn) playPauseBtn.textContent = '⏸';

    updateUI(videoId, tempTitle, tempArtist);
    startProgressBar();
    savePlayerState();
  }

  // Bấm nút "Phát nhạc" hoặc nhấn Enter trong ô nhập link
  if (loadBtn) {
    loadBtn.addEventListener('click', handleLoadVideo);
  }
  if (urlInput) {
    urlInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        handleLoadVideo();
      }
    });
  }

  // Nút Play / Pause
  if (playPauseBtn) {
    playPauseBtn.addEventListener('click', () => {
      if (!isPlayerReady || !player) return;

      if (!currentVideoId) {
        if (urlInput) urlInput.focus();
        return;
      }

      if (isPlaying) {
        player.pauseVideo();
      } else {
        // Nếu bài hát đã chạy hết thì phát lại từ đầu
        if (player.getPlayerState() === YT.PlayerState.ENDED) {
          player.seekTo(0, true);
        }
        player.playVideo();
      }
    });
  }

  // Nút Tua lùi 10s (⏮) và Tua tới 10s (⏭)
  if (prevBtn) {
    prevBtn.addEventListener('click', () => {
      if (!isPlayerReady || !player || !currentVideoId) return;
      const newTime = Math.max(0, player.getCurrentTime() - 10);
      player.seekTo(newTime, true);
      savePlayerState();
    });
  }

  if (nextBtn) {
    nextBtn.addEventListener('click', () => {
      if (!isPlayerReady || !player || !currentVideoId) return;
      const duration = player.getDuration();
      if (duration > 0) {
        const newTime = Math.min(duration - 1, player.getCurrentTime() + 10);
        player.seekTo(newTime, true);
        savePlayerState();
      }
    });
  }

  // Nút Lặp lại (🔁)
  if (loopBtn) {
    updateLoopButtonUI();
    loopBtn.addEventListener('click', () => {
      isLooping = !isLooping;
      updateLoopButtonUI();
      savePlayerState();
    });
  }

  // Bấm vào thanh tiến trình để tua trực tiếp
  if (progressContainer) {
    progressContainer.style.cursor = 'pointer';
    progressContainer.addEventListener('click', (e) => {
      if (!isPlayerReady || !player || !currentVideoId) return;
      const duration = player.getDuration();
      if (!duration || duration <= 0) return;

      const rect = progressContainer.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      const targetTime = ratio * duration;

      player.seekTo(targetTime, true);
      const progressBar = document.getElementById('progress-bar');
      if (progressBar) progressBar.style.width = (ratio * 100) + '%';
      savePlayerState();
    });
  }

  // Nút Like (lưu trạng thái vào localStorage)
  if (likeBtn) {
    likeBtn.addEventListener('click', () => {
      likeBtn.classList.toggle('liked');
      savePlayerState();
    });
  }
});

// Lưu chính xác vị trí đang phát trước khi người dùng đóng tab hoặc chuyển trang
window.addEventListener('pagehide', savePlayerState);
window.addEventListener('beforeunload', savePlayerState);