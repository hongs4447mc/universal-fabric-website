const menuButton=document.querySelector('.menu-toggle');const nav=document.querySelector('.main-nav');if(menuButton&&nav){menuButton.addEventListener('click',()=>{const open=nav.classList.toggle('open');menuButton.setAttribute('aria-expanded',String(open));});nav.querySelectorAll('a').forEach(a=>a.addEventListener('click',()=>{nav.classList.remove('open');menuButton.setAttribute('aria-expanded','false');}));}const year=document.querySelector('#year');if(year)year.textContent=new Date().getFullYear();const toast=document.querySelector('.toast');document.querySelectorAll('[data-placeholder]').forEach(button=>button.addEventListener('click',()=>{if(!toast)return;toast.textContent='Checkout is not connected yet. No payment has been taken.';toast.classList.add('show');window.clearTimeout(window.__ufToastTimer);window.__ufToastTimer=window.setTimeout(()=>toast.classList.remove('show'),3200);}));

// Open the private UF Owner Dashboard with Ctrl + Alt + Shift + T.
document.addEventListener('keydown',(event)=>{
  if(event.ctrlKey&&event.altKey&&event.shiftKey&&event.key.toLowerCase()==='t'){
    event.preventDefault();
    window.open('https://hongs4447mc.github.io/universal-fabric-website/owner/','_blank','noopener,noreferrer');
  }
});


/* Universal Fabric purchase-request form. Public key only; owner credentials stay server-side. */
(() => {
  const form = document.querySelector("#uf-purchase-request-form");
  if (!form) return;
  const status = document.querySelector("#uf-request-status");
  const submit = form.querySelector('button[type="submit"]');
  const endpoint = "https://lqkpqmhlfpjljrvbfrtv.supabase.co/functions/v1/uf-purchase-request";
  const publishableKey = "sb_publishable_rf6y3iO5sgz6Eo-vLfshFQ_iN3L4kZx";

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!form.reportValidity()) return;
    const fields = Object.fromEntries(new FormData(form).entries());
    submit.disabled = true;
    submit.textContent = "Submitting…";
    status.classList.remove("request-status-error", "request-status-success");
    status.textContent = "Submitting your request securely…";
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "apikey": publishableKey
        },
        body: JSON.stringify(fields)
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Your request could not be submitted.");
      form.reset();
      const reference = result.reference ? " Reference: " + result.reference + "." : "";
      status.textContent = "Request received for owner review." + reference + " No payment has been taken. Save this reference and use it if you contact UF support.";
      status.classList.add("request-status-success");
    } catch (error) {
      status.textContent = error?.message || "Your request could not be submitted. Please try again.";
      status.classList.add("request-status-error");
    } finally {
      submit.disabled = false;
      submit.innerHTML = 'Submit purchase request <span>→</span>';
    }
  });
})();
