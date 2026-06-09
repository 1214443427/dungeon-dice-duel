const dashboard = document.getElementById('runs-dashboard')

async function readJson(response, fallbackMessage) {
  const bodyText = await response.text();
  let data;

  try {
    data = bodyText ? JSON.parse(bodyText) : {};
  } catch {
    throw new Error(`${fallbackMessage} (HTTP ${response.status})`);
  }

  if (!response.ok) {
    throw new Error(data.message || `${fallbackMessage} (HTTP ${response.status})`);
  }

  return data;
}

async function getStats(){
    try 
    {
        const res = await fetch('/api/auth/me/stats', {
          method: 'GET'
        })
        if(res.ok){
            const data = await readJson(res)
            if(data.length === 0){
                dashboard.innerHTML = '<p>No stats available.</p>';
            }else{
                dashboard.innerHTML = data.map(run => `
                    <div class="run-card">
                        <p><strong>Run ID:</strong> ${run.id}</p>
                        <p><strong>Total Battles:</strong> ${run.total_battles}</p>
                        <p><strong>Wins:</strong> ${run.wins}</p>
                        <p><strong>Losses:</strong> ${run.losses}</p>
                        <p><strong>Date:</strong> ${new Date(run.created_at).toLocaleString()}</p>
                    </div>
                `).join('');
            }
        }
    }
    catch(error){
        console.error('Error fetching stats:', error);
        dashboard.innerHTML = `<p>Error fetching stats: ${error.message}</p>`;
    }
}


getStats()