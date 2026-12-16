// --- GLOBALS & STATE ---
let currentUser = null;
let dailyGoal = 2000;
let consumedCals = 0;
let foodHistory = [];
let dailyGoalMet = false;

async function apiRequest(path, payload = null) {
    const method = payload === null ? 'GET' : 'POST';
    const options = {
        method,
        headers: { 'Content-Type': 'application/json' }
    };

    if (payload !== null) {
        options.body = JSON.stringify(payload);
    }

    const response = await fetch(path, options);
    const data = await response.json().catch(() => ({}));

    if (!response.ok || data.status === 'error') {
        throw new Error(data.reply || data.message || (typeof data.detail === 'string' && data.detail) || 'Request failed.');
    }

    return data;
}

// Remove passwords cached by earlier releases.
localStorage.removeItem('kaloria_profile');
localStorage.removeItem('kaloria_current_user');
const el = id => document.getElementById(id);
let entries = [];
const key = name => 'kaloria:' + currentUser.email + ':' + name;
const day = date => Date.UTC(date.getFullYear(),date.getMonth(),date.getDate()) / 86400000;

function refreshMeals() {
    const today = day(new Date());
    foodHistory = entries.filter(row => day(new Date(row.logged_at)) === today)
        .map(row => ({name:row.food_name, cals:row.calories}));
    consumedCals = foodHistory.reduce((sum,row) => sum + row.cals,0);
    if (consumedCals < dailyGoal) dailyGoalMet = false;
    const days = new Set(entries.map(row => day(new Date(row.logged_at))));
    let count = 0;
    for (let d = days.has(today) ? today : today-1; days.has(d); d--) count++;
    el('dash-streak').innerText = count;
    el('dash-coins').innerText = Number(localStorage.getItem(key('xp')) || 0);
    for (const n of [7,30]) {
        const start = localStorage.getItem(key('goal'+n));
        if (start) {
            const progress = Math.min(count, today-Number(start)+Number(days.has(today)), n);
            el('streak-'+n+'-btn').innerText = progress >= n ? 'Completed' : progress+' / '+n+' days';
        }
    }
    updateDashboardStats();
}

async function logMeal(meal, points, button) {
    if (button.disabled) return false;
    button.disabled = true;
    try {
        const data = {user_email:currentUser.email, food_name:meal.food_name};
        for (const field of ['calories','protein','carbs','fat']) {
            data[field] = Math.round(Number(meal[field] ?? (field === 'calories' ? NaN : 0)));
            if (!Number.isFinite(data[field]) || data[field] < 0) throw Error('Invalid nutrition data.');
        }
        const result = await apiRequest('/api/food-log', data);
        entries.push(result.data);
        localStorage.setItem(key('xp'), Number(localStorage.getItem(key('xp')) || 0)+points);
        refreshMeals();
        return true;
    } catch (err) {
        alert(err.message);
        return false;
    } finally { button.disabled = false; }
}

el('logout').onclick = async () => {
    try { await apiRequest('/api/auth/logout', {}); location.reload(); }
    catch (err) { alert(err.message); }
};

// --- CORE FUNCTIONS ---
function updateDashboardStats() {
    document.getElementById('cals-consumed').innerText = consumedCals;
    document.getElementById('cals-goal').innerText = dailyGoal;

    const perc = Math.min((consumedCals / dailyGoal) * 100, 100);
    document.getElementById('cals-progress').style.width = perc + '%';

    if (consumedCals >= dailyGoal && !dailyGoalMet) {
        dailyGoalMet = true;
        alert('🎉 CONGRATULATIONS! You have met your daily calorie and nutrition target! 🎉');
    }

    const currentXP = parseInt(document.getElementById('dash-coins').innerText, 10) || 0;
    const level = Math.floor(currentXP / 100) + 1;
    const nextBoundary = level * 100;
    const diff = nextBoundary - currentXP;

    document.getElementById('next-achieve-level').innerText = `Level ${level}`;
    document.getElementById('next-achieve-xp').innerText = `${diff} XP to go`;

    const historyList = document.getElementById('food-history-list');
    if (foodHistory.length === 0) {
        historyList.innerHTML = '<p class="text-muted sm-text">No meals logged yet today.</p>';
    } else {
        historyList.innerHTML = '';
        foodHistory.forEach((item) => {
            const row = document.createElement('div');
            row.className = 'history-item';
            row.textContent = item.name + ' · ' + item.cals + ' kcal';
            historyList.append(row);
        });
    }
}

function createLeaves() {
    const container = document.getElementById('leaves-container');
    if (!container) return;
    for (let i = 0; i < 30; i++) {
        const leaf = document.createElement('div');
        leaf.className = 'leaf';
        leaf.style.left = Math.random() * 100 + 'vw';
        leaf.style.animationDuration = (Math.random() * 5 + 5) + 's';
        leaf.style.animationDelay = (Math.random() * 5) + 's';
        leaf.style.opacity = Math.random() * 0.5 + 0.1;
        leaf.style.transform = `scale(${Math.random() * 0.5 + 0.5})`;
        container.appendChild(leaf);
    }
}

window.addEventListener('DOMContentLoaded', () => {
    createLeaves();
    let loadPerc = 0;
    const loaderBar = document.getElementById('loader-bar');
    const loaderText = document.getElementById('loader-text');

    const interval = setInterval(() => {
        loadPerc += Math.floor(Math.random() * 15) + 5;
        if (loadPerc >= 100) {
            loadPerc = 100;
            clearInterval(interval);
            setTimeout(() => {
                const loaderScreen = document.getElementById('loader-screen');
                loaderScreen.style.opacity = '0';
                setTimeout(() => {
                    loaderScreen.style.display = 'none';
                    const auth = document.getElementById('auth-screen');
                    auth.style.display = 'flex';
                    setTimeout(() => auth.style.opacity = '1', 50);
                }, 1000);
            }, 500);
        }
        if (loaderBar) loaderBar.style.width = loadPerc + '%';
        if (loaderText) loaderText.innerText = `Initializing Systems: ${loadPerc}%`;
    }, 200);
});

const authLoginPanel = document.getElementById('login-panel');
const authRegisterPanel = document.getElementById('register-panel');

function showLoginPanel() {
    if (authLoginPanel) authLoginPanel.style.display = 'block';
    if (authRegisterPanel) authRegisterPanel.style.display = 'none';
}

function showRegisterPanel() {
    if (authLoginPanel) authLoginPanel.style.display = 'none';
    if (authRegisterPanel) authRegisterPanel.style.display = 'block';
}

if (authLoginPanel && authRegisterPanel) {
    showLoginPanel();

    document.getElementById('to-register').addEventListener('click', (e) => {
        e.preventDefault();
        showRegisterPanel();
    });

    document.getElementById('to-login').addEventListener('click', (e) => {
        e.preventDefault();
        showLoginPanel();
    });
}

async function enterDashboard(userParams) {
    currentUser = userParams;
    entries = (await apiRequest('/api/food-log')).data;
    refreshMeals();
    el('auth-password').value = el('reg-password').value = '';
    document.getElementById('dash-name').innerText = currentUser.name || 'User';
    document.getElementById('dash-mode').innerText = currentUser.condition && currentUser.condition !== 'none'
        ? `${currentUser.condition.toUpperCase()} MODE`
        : 'NORMAL MODE';

    const alertElement = document.getElementById('system-alert-text');
    if (alertElement && currentUser.condition && currentUser.condition !== 'none') {
        alertElement.innerText = `Active ${currentUser.condition} protocol. Adjusting iron, folic acid, and daily caloric recommendations for optimal health.`;
    }

    const savedAvatar = localStorage.getItem(key('avatar'));
    if (savedAvatar) {
        document.getElementById('sidebar-avatar').src = savedAvatar;
    }

    const auth = document.getElementById('auth-screen');
    auth.style.opacity = '0';
    setTimeout(() => {
        auth.style.display = 'none';
        const dash = document.getElementById('app-dashboard');
        dash.style.display = 'grid';
        setTimeout(() => dash.style.opacity = '1', 50);
        document.body.style.overflow = 'auto';
        updateDashboardStats();
    }, 1000);
}

async function handleLogin() {
    const email = document.getElementById('auth-email').value.trim();
    const pass = document.getElementById('auth-password').value;

    if (!email || !pass) {
        alert('Enter email and password.');
        return;
    }

    try {
        const response = await apiRequest('/api/auth/login', { email, password: pass });
        const profile = response.data;
        await enterDashboard(profile);
    } catch (error) {
        alert(error.message || 'Incorrect email or password.');
    }
}

async function handleRegister() {
    const name = document.getElementById('reg-name').value.trim();
    const email = document.getElementById('reg-email').value.trim();
    const password = document.getElementById('reg-password').value;
    const age = parseInt(document.getElementById('reg-age').value, 10);
    const weight = parseInt(document.getElementById('reg-weight').value, 10);
    const job = document.getElementById('reg-job').value;
    const condition = document.getElementById('reg-condition').value;

    if (!name || !email || !password || !age || !weight) {
        alert('Please fill all base metrics, including Email and Password.');
        return;
    }

    try {
        const response = await apiRequest('/api/auth/register', { name, email, password, age, weight, job, condition });
        const profile = response.data;
        await enterDashboard(profile);
    } catch (error) {
        alert(error.message || 'Could not create your profile.');
    }
}

document.getElementById('login-btn').addEventListener('click', handleLogin);
document.getElementById('register-btn').addEventListener('click', handleRegister);

const navItems = document.querySelectorAll('.menu-item');
const views = document.querySelectorAll('.view-container');

navItems.forEach((item) => {
    item.addEventListener('click', (e) => {
        e.preventDefault();
        navItems.forEach((nav) => nav.classList.remove('active'));
        item.classList.add('active');

        const target = item.getAttribute('data-target');
        views.forEach((view) => {
            view.style.display = 'none';
        });
        const targetView = document.getElementById('view-' + target);
        if (targetView) targetView.style.display = 'block';

        document.getElementById('view-title').innerText = item.innerText;
    });
});

document.getElementById('profile-edit-btn').addEventListener('click', () => {
    if (currentUser) {
        document.getElementById('edit-name').value = currentUser.name || '';
        document.getElementById('edit-age').value = currentUser.age || '';
        document.getElementById('edit-weight').value = currentUser.weight || '';
        document.getElementById('edit-job').value = currentUser.job || 'desk_job';
        document.getElementById('edit-condition').value = currentUser.condition || 'none';
    }
    document.getElementById('profile-modal').style.display = 'flex';
});

document.getElementById('close-profile-btn').addEventListener('click', () => {
    document.getElementById('profile-modal').style.display = 'none';
});

async function saveProfileChanges() {
    const name = document.getElementById('edit-name').value.trim();
    const age = parseInt(document.getElementById('edit-age').value, 10);
    const weight = parseInt(document.getElementById('edit-weight').value, 10);
    const job = document.getElementById('edit-job').value;
    const condition = document.getElementById('edit-condition').value;

    if (!name || !age || !weight) {
        alert('Please fill all fields.');
        return;
    }

    const updatedProfile = {
        ...currentUser,
        name,
        age,
        weight,
        job,
        condition,
        
    };

    try {
        const response = await apiRequest('/api/auth/update-profile', updatedProfile);
        const profile = response.data;
        document.getElementById('profile-modal').style.display = 'none';
        await enterDashboard(profile);
    } catch (error) {
        alert(error.message || 'Saving profile failed.');
    }
}

document.getElementById('save-profile-btn').addEventListener('click', saveProfileChanges);

document.getElementById('quick-log').addEventListener('click', async () => {
    const foodName = prompt('Enter food name:');
    if (!foodName) return;

    const weightInput = prompt('Enter weight in grams:');
    const weightG = parseInt(weightInput, 10);
    if (Number.isNaN(weightG) || weightG <= 0) return;

    try {
        const response = await apiRequest('/api/estimate-food', {
            food_name: foodName,
            weight_g: weightG
        });

        await logMeal({...response.data,food_name:foodName+' ('+weightG+'g)'},10,el('quick-log'));
    } catch (error) {
        alert(error.message || 'USDA lookup failed.');
    }
});

for (const n of [7,30]) {
    el('streak-'+n+'-btn').onclick = () => {
        if (!localStorage.getItem(key('goal'+n))) localStorage.setItem(key('goal'+n), day(new Date()));
        refreshMeals();
    };
}

document.getElementById('avatar-upload').addEventListener('change', (e) => {
    if (e.target.files.length > 0) {
        const file = e.target.files[0];
        const reader = new FileReader();
        reader.onloadend = () => {
            const base64Str = reader.result;
            document.getElementById('sidebar-avatar').src = base64Str;
            localStorage.setItem(key('avatar'), base64Str);
        };
        reader.readAsDataURL(file);
    }
});

const fileInput = document.getElementById('food-image-input');
const fileName = document.getElementById('file-name');
const analyzeBtn = document.getElementById('analyze-vision-btn');
let scan = null;
async function compact(file) {
    if (file.size <= 3500000) return file;
    const img = await createImageBitmap(file);
    const canvas = document.createElement('canvas');
    const scale = Math.min(1,1600/Math.max(img.width,img.height));
    canvas.width = Math.max(1,Math.round(img.width*scale));
    canvas.height = Math.max(1,Math.round(img.height*scale));
    canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);
    img.close();
    const blob = await new Promise(resolve => canvas.toBlob(resolve,'image/jpeg',0.85));
    if (!blob || blob.size > 4000000) throw Error('Choose a smaller photo.');
    return blob;
}

fileInput.addEventListener('change', (e) => {
    if (e.target.files.length > 0) {
        const file = e.target.files[0];
        scan = null;
        el('scan-results').style.display = 'none';
        fileName.innerText = file.name;
        analyzeBtn.disabled = false;

        const reader = new FileReader();
        reader.onloadend = () => {
            if (file !== fileInput.files[0]) return;
            const preview = document.getElementById('food-preview');
            preview.src = reader.result;
            preview.style.display = 'block';
        };
        reader.readAsDataURL(file);
    }
});

analyzeBtn.addEventListener('click', async () => {
    const selectedFile = fileInput.files[0];
    if (!selectedFile) return;

    analyzeBtn.innerHTML = '<i class="ph ph-spinner ph-spin"></i> SCANNING (CAN TAKE ~1 MIN)...';
    const resultsBox = document.getElementById('scan-results');
    const messageEl = document.getElementById('scan-message');
    const detailsEl = document.getElementById('scan-details');
    const logBtn = document.getElementById('confirm-log-btn');

    try {
        // The browser sets the multipart Content-Type/boundary itself.
        const formData = new FormData();
        analyzeBtn.disabled = fileInput.disabled = true;
        scan = null;
        resultsBox.style.display = 'none';
        formData.append('file', await compact(selectedFile), 'meal.jpg');
        const response = await fetch('/api/scan-food', { method: 'POST', body: formData });
        const result = await response.json();

        const statusMessages = {
            not_food: 'No food was detected in this image. Please upload a clear food image.',
            nutrition_lookup_error: 'Food detected, but nutritional information could not be retrieved.',
            nutrition_data_error: 'Food was identified, but nutrition data could not be calculated.'
        };

        resultsBox.style.display = 'block';
        if (result.status === 'success') {
            scan = result;
            document.getElementById('scan-food-name').innerText = result.food_name;
            document.getElementById('scan-calories').innerText = result.calories;
            document.getElementById('scan-protein').innerText = `${result.protein}g`;
            document.getElementById('scan-carbs').innerText = `${result.carbs}g`;
            document.getElementById('scan-fat').innerText = `${result.fat}g`;
            document.getElementById('scan-portion').innerText = `${result.estimated_portion_grams}g`;
            document.getElementById('scan-confidence').innerText = result.confidence_score;
            messageEl.style.display = 'none';
            detailsEl.style.display = 'block';
            logBtn.style.display = '';
        } else {
            messageEl.innerText = statusMessages[result.status] || result.message || result.notes || 'Scan failed.';
            messageEl.style.display = 'block';
            detailsEl.style.display = 'none';
            logBtn.style.display = 'none';
        }
    } catch (error) {
        console.error('Neural scan failed:', error);
        alert('Neural scan failed.');
    } finally {
        analyzeBtn.disabled = fileInput.disabled = false;
        analyzeBtn.innerHTML = 'INITIALIZE SCAN';
    }
});


document.getElementById('confirm-log-btn').addEventListener('click', async () => {
    if (!scan || !(await logMeal(scan,50,el('confirm-log-btn')))) return;
    scan = null;
    fileInput.value = '';
    document.getElementById('scan-results').style.display = 'none';
    document.getElementById('food-preview').style.display = 'none';
    fileName.innerText = 'No file selected';
    analyzeBtn.disabled = true;

    document.querySelector('[data-target="home"]').click();
});

const chatInput = document.getElementById('chat-input');
const sendBtn = document.getElementById('send-chat-btn');
const history = document.getElementById('chat-history');

function message(role, text) {
    const row = document.createElement('div');
    row.className = 'chat-msg '+role;
    const bubble = document.createElement('div');
    bubble.className = 'msg-bubble';
    bubble.style.whiteSpace = 'pre-wrap';
    bubble.textContent = text;
    row.append(bubble);
    history.append(row);
    history.scrollTop = history.scrollHeight;
}
async function sendChat() {
    const text = chatInput.value.trim();
    if (!text || sendBtn.disabled) return;
    sendBtn.disabled = true;
    message('user',text);
    chatInput.value = '';
    try {
        const {age,weight,job,condition} = currentUser;
        const result = await apiRequest('/api/chat',{user_message:text,user_profile:{age,weight,job,condition}});
        message('bot',result.reply);
    } catch (error) {
        message('bot',error.message);
        if (!chatInput.value) chatInput.value = text;
    } finally { sendBtn.disabled = false; }
}

sendBtn.addEventListener('click', sendChat);
chatInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') sendChat();
});
