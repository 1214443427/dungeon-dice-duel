// ===== Check if user is signed in =====
export async function checkAuth() {
  try {
    const res = await fetch('/api/auth/me')

    if (!res.ok) {
      console.warn('Unexpected response:', res.status)
      return false
    } 
  
    const user = await res.json()
    if (!user.isLoggedIn) {
      return {
        name: false,
        token: user.token
      }
    }
    return {
      name: user.name,
      token: user.token
    }

  } catch (err) {
    console.log(err, 'Auth check failed')
    return false 
  }
}
  
  // ===== Greet user or guest =====
  
export function renderGreeting(name) {
  const user = name ? name : 'Guest'
  document.getElementById('greeting').textContent = `Welcome, ${user}!`
}
  
  // ===== Only display logout button if logged in, else display log in/sign in options =====
  
export function showHideMenuItems(name) {
  const isLoggedIn = name
  document.getElementById('login').style.display = isLoggedIn ? 'none' : 'inline-flex'
  document.getElementById('signup').style.display = isLoggedIn ? 'none' : 'inline-flex'
  document.getElementById('logout-btn').style.display = isLoggedIn ? 'inline-flex' : 'none'
  document.getElementById('stats').style.display = isLoggedIn ? 'inline-flex' : 'none'
}
  