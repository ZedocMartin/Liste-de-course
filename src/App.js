import React, { useState, useEffect } from "react";

const SCRIPT_URL = "https://script.google.com/macros/s/AKfycbxowivC2gbRzfjmVldqvVvTg-G-eBkAPvfcOyCTH2LZViJQO5_Cspa7qj6hQX5EdO72pA/exec";

export default function App() {
  const [vue, setVue] = useState("choix");
  const [utilisateur, setUtilisateur] = useState("");
  const [saisieUtilisateur, setSaisieUtilisateur] = useState("");

  const [catalogue, setCatalogue] = useState([]);
  const [panier, setPanier] = useState([]);
  const [chargement, setChargement] = useState(false);
  const [erreur, setErreur] = useState(null);

  const [nouveauProduit, setNouveauProduit] = useState("");
  const [nouvelleQty, setNouvelleQty] = useState(1);
  const [filtreType, setFiltreType] = useState("courants");

  // Détection si l'utilisateur est Charlène (tolère majuscules/accents)
  const estCharlene =
    utilisateur
      .trim()
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "") === "charlene";

  const executerRequete = async (queryParams = "") => {
    setChargement(true);
    setErreur(null);

    const fullUrl = queryParams ? `${SCRIPT_URL}?${queryParams}` : SCRIPT_URL;

    const traiterDonnees = (data) => {
      if (data && data.catalogue) {
        const catalogueFormatte = data.catalogue
          .map((item) => {
            const estCourant =
              item.courant === true ||
              String(item.courant).toUpperCase() === "TRUE";

            return {
              id: String(item.id),
              nom: item.nom,
              user: item.user,
              quantite: 1,
              coche: false,
              courant: estCourant,
            };
          })
          .sort((a, b) =>
            a.nom.toLowerCase().localeCompare(b.nom.toLowerCase(), "fr", {
              sensitivity: "base",
            })
          );

        setCatalogue(catalogueFormatte);

        setPanier(
          data.panier.map((item) => ({
            id: String(item.id),
            nom: item.nom,
            user: item.user,
            achete:
              item.achete === true ||
              String(item.achete).toUpperCase() === "TRUE",
          }))
        );
      }
    };

    try {
      const response = await fetch(fullUrl, { method: "GET" });
      const contentType = response.headers.get("content-type");

      if (response.ok && contentType && contentType.includes("application/json")) {
        const data = await response.json();
        traiterDonnees(data);
        setChargement(false);
        return;
      }
    } catch (e) {
      console.warn("Fetch direct bloqué, bascule JSONP...", e);
    }

    return new Promise((resolve) => {
      const callbackName = "jsonp_cb_" + Math.round(100000 * Math.random());
      const separateur = queryParams ? "&" : "?";
      const jsonpUrl = `${SCRIPT_URL}${
        queryParams ? "?" + queryParams : ""
      }${separateur}callback=${callbackName}&t=${Date.now()}`;

      const scriptTag = document.createElement("script");
      scriptTag.id = callbackName;
      scriptTag.src = jsonpUrl;

      const nettoyer = () => {
        delete window[callbackName];
        const el = document.getElementById(callbackName);
        if (el && el.parentNode) {
          try {
            el.parentNode.removeChild(el);
          } catch (err) {}
        }
        setChargement(false);
      };

      const timeoutId = setTimeout(() => {
        nettoyer();
        setErreur("⚠️ Problème de connexion avec Google Sheets.");
        resolve();
      }, 8000);

      window[callbackName] = (data) => {
        clearTimeout(timeoutId);
        traiterDonnees(data);
        nettoyer();
        resolve();
      };

      scriptTag.onerror = () => {
        clearTimeout(timeoutId);
        nettoyer();
        setErreur("Erreur de connexion avec Google Sheets.");
        resolve();
      };

      document.body.appendChild(scriptTag);
    });
  };

  const chargerDonnees = () => {
    executerRequete();
  };

  useEffect(() => {
    const p = localStorage.getItem("prenom_family");
    if (p) setUtilisateur(p);
    chargerDonnees();
  }, []);

  const enregistrerPrenom = () => {
    if (saisieUtilisateur.trim()) {
      const prenomPropre = saisieUtilisateur.trim();
      localStorage.setItem("prenom_family", prenomPropre);
      setUtilisateur(prenomPropre);
      chargerDonnees();
    }
  };

  const majQty = (id, delta) => {
    setCatalogue(
      catalogue.map((item) =>
        item.id === id
          ? { ...item, quantite: Math.max(1, item.quantite + delta) }
          : item
      )
    );
  };

  const toggleCatalogue = (id) => {
    setCatalogue(
      catalogue.map((item) =>
        item.id === id ? { ...item, coche: !item.coche } : item
      )
    );
  };

  const extraireNomBase = (str) =>
    str.replace(/\s*\([^)]*\)\s*$/, "").trim().toLowerCase();

  const ajouterAuPanier = async () => {
    const coches = catalogue.filter((item) => item.coche);

    if (coches.length === 0 && !nouveauProduit.trim()) {
      alert("⚠️ Aucun article sélectionné ou saisi !");
      return;
    }

    const ajoutsBruts = coches.map((c) => ({
      nomBase: c.nom,
      quantite: c.quantite,
    }));

    let nouveauNomCatalogue = "";

    if (nouveauProduit.trim()) {
      const nomSaisi = nouveauProduit.trim();

      // Normalisation pour comparer sans tenir compte de la casse, des accents ni du 's' final
      const normaliserNom = (str) =>
        str
          .toLowerCase()
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .trim()
          .replace(/s$/, "");

      const nomSaisiNormalise = normaliserNom(nomSaisi);

      // On cherche si un article similaire existe déjà dans le catalogue
      const articleSimilaire = catalogue.find(
        (item) => normaliserNom(item.nom) === nomSaisiNormalise
      );

      if (articleSimilaire) {
        // S'il existe (ex: "Soupe" vs "Soupes"), on utilise le nom officiel du catalogue et on affiche l'alerte
        ajoutsBruts.push({ nomBase: articleSimilaire.nom, quantite: nouvelleQty });
        alert(`Article existant : ${articleSimilaire.nom} ajouté`);
      } else {
        // S'il n'existe pas du tout, on l'ajoute au panier ET on l'envoie pour création dans le catalogue
        ajoutsBruts.push({ nomBase: nomSaisi, quantite: nouvelleQty });
        nouveauNomCatalogue = nomSaisi;
      }
    }

    const ajoutsFinaux = [];

    for (const item of ajoutsBruts) {
      const existeDansPanier = panier.find(
        (p) => extraireNomBase(p.nom) === item.nomBase.toLowerCase()
      );

      if (existeDansPanier) {
        const confirmerAjout = window.confirm(
          `⚠️ L'article "${item.nomBase}" est déjà dans le panier (ajouté par ${existeDansPanier.user}).\n\nVoulez-vous l'ajouter à nouveau ?`
        );

        if (!confirmerAjout) continue;
      }

      const nomFormate =
        item.quantite > 1 ? `${item.nomBase} (x${item.quantite})` : item.nomBase;

      ajoutsFinaux.push({
        nom: nomFormate,
        user: utilisateur,
        quantite: item.quantite,
      });
    }

    if (ajoutsFinaux.length === 0) {
      // Même si aucun ajout final n'est validé, on nettoie le champ par sécurité
      setNouveauProduit("");
      setNouvelleQty(1);
      return;
    }

    const query = `action=ajouter&user=${encodeURIComponent(
      utilisateur
    )}&articles=${encodeURIComponent(
      JSON.stringify(ajoutsFinaux)
    )}&nouveauCatalogue=${encodeURIComponent(nouveauNomCatalogue)}`;

    await executerRequete(query);

    // Réinitialisation systématique du champ texte et de la quantité à la fin
    setNouveauProduit("");
    setNouvelleQty(1);
  };

  // CORRECTION ICI : Ajout du paramètre &user=... lors du cochage
  const toggleAchete = (id, etatActuel) => {
    setPanier(
      panier.map((item) =>
        item.id === id ? { ...item, achete: !etatActuel } : item
      )
    );

    const query = `action=cocher&id=${encodeURIComponent(
      id
    )}&achete=${!etatActuel}&user=${encodeURIComponent(utilisateur)}`;
    executerRequete(query);
  };

  // CORRECTION ICI : Ajout du paramètre &user=... lors du vidage du panier
  const viderPanier = () => {
    if (window.confirm("Tout a été acheté ? Réinitialiser le panier ?")) {
      executerRequete(`action=vider&user=${encodeURIComponent(utilisateur)}`);
      setVue("choix");
    }
  };

  const ouvrirPanier = () => {
    if (panier.length === 0) {
      alert("⚠️ Le panier est actuellement vide !");
      return;
    }
    setVue("panier");
  };

  const toutAchete = panier.length > 0 && panier.every((item) => item.achete);

  const catalogueFiltre = catalogue.filter((item) => {
    if (filtreType === "courants") return item.courant === true;
    if (filtreType === "rares") return item.courant === false;
    return true;
  });

  if (!utilisateur) {
    return (
      <div style={{ ...styles.container, background: "#f1f5f9" }} translate="no" className="notranslate">
        <div style={styles.welcomeCard}>
          <div style={styles.appIcon}>🛒</div>
          <h2 style={styles.welcomeTitle}>Mes Courses</h2>
          <p style={styles.welcomeSub}>
            Bienvenue ! Indiquez votre prénom pour commencer.
          </p>
          <div style={{ width: "100%", marginTop: "16px" }}>
            <label style={styles.label}>Prénom</label>
            <input
              type="text"
              placeholder="Ex: Charlène, David..."
              value={saisieUtilisateur}
              onChange={(e) => setSaisieUtilisateur(e.target.value)}
              style={styles.input}
            />
            <button
              onClick={enregistrerPrenom}
              style={{ ...styles.btnPrimary, background: "#3b82f6" }}
            >
              Commencer
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      style={{
        ...styles.container,
        background: estCharlene ? "#f3e8ff" : "#e0f2fe", // Violet si Charlène, Bleu sinon
      }}
      translate="no"
      className="notranslate"
    >
{/* Header */}
<div style={styles.header}>
  <div style={styles.userInfo}>
    <span style={{ ...styles.avatar, background: estCharlene ? "#7e22ce" : "#0284c7" }}>
      {utilisateur.charAt(0).toUpperCase()}
    </span>
    <div>
      <div style={styles.userName}>{utilisateur}</div>
      <div style={styles.userSub}>Connecté</div>
    </div>
  </div>
  
  {/* Conteneur pour les boutons à droite */}
  <div style={{ display: "flex", gap: "8px" }}>
    <a
      href="https://datastudio.google.com/reporting/65b6cce6-e22b-496a-8e2f-7000b50552e6"
      target="_blank"
      rel="noopener noreferrer"
      style={{
        ...styles.btnSynchro,
        background: estCharlene ? "#f3e8ff" : "#e0f2fe",
        color: estCharlene ? "#7e22ce" : "#0369a1",
        textDecoration: "none",
        display: "flex",
        alignItem: "center",
        justifyContent: "center",
      }}
      title="Voir les statistiques"
    >
      📊 Stats
    </a>
    
    <button 
      onClick={chargerDonnees} 
      style={{ 
        ...styles.btnSynchro, 
        background: estCharlene ? "#f3e8ff" : "#e0f2fe", 
        color: estCharlene ? "#7e22ce" : "#0369a1", 
      }}
    > 
      🔄 Sync 
    </button>
  </div>
</div>

      {chargement && (
        <div
          style={{
            ...styles.loadingBanner,
            color: estCharlene ? "#7e22ce" : "#0284c7",
          }}
        >
          Synchronisation en cours...
        </div>
      )}

      {erreur && (
        <div style={styles.errorBanner}>
          {erreur}{" "}
          <button onClick={chargerDonnees} style={styles.btnRetry}>
            Réessayer
          </button>
        </div>
      )}

      {vue === "choix" ? (
        <div>
          <button
            onClick={ouvrirPanier}
            style={{
              ...styles.btnPanierBanner,
              background: estCharlene
                ? "linear-gradient(135deg, #7e22ce 0%, #a855f7 100%)"
                : "linear-gradient(135deg, #0284c7 0%, #38bdf8 100%)",
              boxShadow: estCharlene
                ? "0 6px 16px rgba(126, 34, 206, 0.25)"
                : "0 6px 16px rgba(2, 132, 199, 0.25)",
            }}
          >
            <span>🛒 Voir le Panier Partagé</span>
            <span style={styles.badge}>{panier.length}</span>
          </button>

          <div style={styles.card}>
            <h3 style={styles.cardTitle}>📋 Articles du Catalogue</h3>

            {/* Filtres Pilles */}
            <div
              style={{
                ...styles.filterContainer,
                background: estCharlene ? "#f3e8ff" : "#e0f2fe",
              }}
            >
              <button
                style={{
                  ...styles.btnFilter,
                  ...(filtreType === "courants"
                    ? {
                        ...styles.btnFilterActive,
                        color: estCharlene ? "#7e22ce" : "#0369a1",
                      }
                    : { color: estCharlene ? "#9333ea" : "#0284c7" }),
                }}
                onClick={() => setFiltreType("courants")}
              >
                ⭐ Courants ({catalogue.filter((i) => i.courant).length})
              </button>
              <button
                style={{
                  ...styles.btnFilter,
                  ...(filtreType === "rares"
                    ? {
                        ...styles.btnFilterActive,
                        color: estCharlene ? "#7e22ce" : "#0369a1",
                      }
                    : { color: estCharlene ? "#9333ea" : "#0284c7" }),
                }}
                onClick={() => setFiltreType("rares")}
              >
                Autres ({catalogue.filter((i) => !i.courant).length})
              </button>
              <button
                style={{
                  ...styles.btnFilter,
                  ...(filtreType === "tous"
                    ? {
                        ...styles.btnFilterActive,
                        color: estCharlene ? "#7e22ce" : "#0369a1",
                      }
                    : { color: estCharlene ? "#9333ea" : "#0284c7" }),
                }}
                onClick={() => setFiltreType("tous")}
              >
                Tous ({catalogue.length})
              </button>
            </div>

            {catalogueFiltre.length === 0 && !chargement ? (
              <p
                style={{
                  color: "#94a3b8",
                  fontSize: "14px",
                  textAlign: "center",
                  padding: "16px 0",
                }}
              >
                Aucun article dans cette catégorie.
              </p>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                {catalogueFiltre.map((item) => (
                  <div
                    key={item.id}
                    style={{
                      ...styles.row,
                      backgroundColor: item.coche
                        ? estCharlene
                          ? "#faf5ff"
                          : "#f0f9ff"
                        : "#fff",
                      borderColor: item.coche
                        ? estCharlene
                          ? "#e9d5ff"
                          : "#bae6fd"
                        : "#f1f5f9",
                    }}
                  >
                    <label style={styles.checkLabel}>
                      <input
                        type="checkbox"
                        checked={item.coche}
                        onChange={() => toggleCatalogue(item.id)}
                        style={{
                          ...styles.checkbox,
                          accentColor: estCharlene ? "#7e22ce" : "#0284c7",
                        }}
                      />
                      <span
                        style={{
                          fontWeight: item.coche ? "600" : "500",
                          color: "#1e293b",
                        }}
                      >
                        {item.nom}{" "}
                        {item.courant && (
                          <span style={{ color: "#d97706" }}>⭐</span>
                        )}
                      </span>
                    </label>

                    <div
                      style={{
                        ...styles.qtyBox,
                        borderColor: estCharlene ? "#e9d5ff" : "#bae6fd",
                      }}
                    >
                      <button
                        onClick={() => majQty(item.id, -1)}
                        style={styles.btnQty}
                      >
                        -
                      </button>
                      <span style={styles.qtyValue}>{item.quantite}</span>
                      <button
                        onClick={() => majQty(item.id, 1)}
                        style={styles.btnQty}
                      >
                        +
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div style={styles.card}>
            <h3 style={styles.cardTitle}>➕ Ajouter un autre article</h3>
            <div style={{ display: "flex", gap: "8px", marginTop: "10px" }}>
              <input
                type="text"
                placeholder="Ex: Pain de mie, Lait..."
                value={nouveauProduit}
                onChange={(e) => setNouveauProduit(e.target.value)}
                style={{ ...styles.input, flex: 1, marginBottom: 0 }}
              />
              <input
                type="number"
                min="1"
                value={nouvelleQty}
                onChange={(e) => setNouvelleQty(parseInt(e.target.value) || 1)}
                style={{
                  ...styles.input,
                  width: "60px",
                  textAlign: "center",
                  marginBottom: 0,
                }}
              />
            </div>
          </div>

          <button
            onClick={ajouterAuPanier}
            style={{
              ...styles.btnPrimary,
              background: estCharlene ? "#6b21a8" : "#0369a1",
              boxShadow: estCharlene
                ? "0 4px 12px rgba(107, 33, 168, 0.25)"
                : "0 4px 12px rgba(3, 105, 161, 0.25)",
            }}
          >
            ➕ Ajouter au Panier
          </button>
        </div>
      ) : (
        <div>
          <button onClick={() => setVue("choix")} style={styles.btnBack}>
            ⬅ Retour au catalogue
          </button>

          <div style={styles.card}>
            <h3 style={styles.cardTitle}>🛒 Caddie Partagé</h3>
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "8px",
                marginTop: "12px",
              }}
            >
              {panier.map((item) => (
                <div
                  key={item.id}
                  style={{
                    ...styles.rowPanier,
                    backgroundColor: item.achete ? "#f8fafc" : "#fff",
                    opacity: item.achete ? 0.6 : 1,
                  }}
                >
                  <label style={styles.checkLabel}>
                    <input
                      type="checkbox"
                      checked={item.achete}
                      onChange={() => toggleAchete(item.id, item.achete)}
                      style={{
                        ...styles.checkbox,
                        accentColor: estCharlene ? "#7e22ce" : "#0284c7",
                      }}
                    />
                    <span
                      style={{
                        textDecoration: item.achete ? "line-through" : "none",
                        color: item.achete ? "#94a3b8" : "#1e293b",
                        fontWeight: "500",
                      }}
                    >
                      {item.nom}
                    </span>
                  </label>
                  <span
                    style={{
                      ...styles.userTag,
                      background: estCharlene ? "#f3e8ff" : "#e0f2fe",
                      color: estCharlene ? "#7e22ce" : "#0369a1",
                    }}
                  >
                    {item.user}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {toutAchete && (
            <button onClick={viderPanier} style={styles.btnSuccess}>
              🎉 Courses terminées ! Vider le panier
            </button>
          )}
        </div>
      )}
    </div>
  );
}

const styles = {
  container: {
    fontFamily: "'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
    padding: "16px",
    maxWidth: "420px",
    margin: "0 auto",
    minHeight: "100vh",
    boxSizing: "border-box",
    transition: "background 0.3s ease",
  },
  welcomeCard: {
    background: "#ffffff",
    padding: "32px 24px",
    borderRadius: "20px",
    boxShadow: "0 10px 25px rgba(0, 0, 0, 0.08)",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    textAlign: "center",
    marginTop: "40px",
  },
  appIcon: {
    fontSize: "48px",
    marginBottom: "12px",
  },
  welcomeTitle: {
    fontSize: "24px",
    fontWeight: "700",
    color: "#0f172a",
    margin: "0 0 8px 0",
  },
  welcomeSub: {
    fontSize: "14px",
    color: "#64748b",
    margin: 0,
  },
  header: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    background: "#ffffff",
    padding: "12px 16px",
    borderRadius: "16px",
    marginBottom: "16px",
    boxShadow: "0 2px 8px rgba(0,0,0,0.05)",
  },
  userInfo: {
    display: "flex",
    alignItems: "center",
    gap: "12px",
  },
  avatar: {
    width: "36px",
    height: "36px",
    borderRadius: "50%",
    color: "#ffffff",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontWeight: "700",
    fontSize: "16px",
  },
  userName: {
    fontWeight: "600",
    fontSize: "14px",
    color: "#0f172a",
  },
  userSub: {
    fontSize: "11px",
    color: "#16a34a",
    fontWeight: "500",
  },
  btnSynchro: {
    border: "none",
    padding: "6px 12px",
    borderRadius: "20px",
    cursor: "pointer",
    fontSize: "12px",
    fontWeight: "600",
  },
  loadingBanner: {
    textAlign: "center",
    padding: "10px",
    fontSize: "13px",
    background: "#ffffff",
    borderRadius: "12px",
    marginBottom: "12px",
    fontWeight: "600",
  },
  errorBanner: {
    textAlign: "center",
    padding: "10px",
    marginBottom: "12px",
    fontSize: "13px",
    background: "#fef2f2",
    color: "#dc2626",
    borderRadius: "12px",
  },
  btnRetry: {
    border: "none",
    background: "#fecaca",
    color: "#991b1b",
    padding: "2px 8px",
    borderRadius: "6px",
    cursor: "pointer",
    marginLeft: "6px",
  },
  btnPanierBanner: {
    width: "100%",
    color: "#ffffff",
    border: "none",
    padding: "14px 18px",
    borderRadius: "16px",
    fontWeight: "600",
    fontSize: "15px",
    cursor: "pointer",
    marginBottom: "16px",
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
  },
  badge: {
    background: "rgba(255, 255, 255, 0.25)",
    padding: "2px 10px",
    borderRadius: "12px",
    fontSize: "13px",
  },
  card: {
    background: "#ffffff",
    padding: "16px",
    borderRadius: "16px",
    marginBottom: "16px",
    boxShadow: "0 2px 8px rgba(0,0,0,0.05)",
  },
  cardTitle: {
    fontSize: "15px",
    fontWeight: "700",
    color: "#0f172a",
    margin: "0 0 12px 0",
  },
  label: {
    display: "block",
    marginBottom: "6px",
    fontWeight: "600",
    fontSize: "13px",
    color: "#475569",
    textAlign: "left",
  },
  input: {
    width: "100%",
    padding: "12px",
    border: "1px solid #e2e8f0",
    borderRadius: "10px",
    fontSize: "14px",
    outline: "none",
    boxSizing: "border-box",
    marginBottom: "12px",
  },
  row: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    padding: "10px 12px",
    borderRadius: "10px",
    border: "1px solid #f1f5f9",
  },
  rowPanier: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    padding: "12px",
    borderRadius: "10px",
    border: "1px solid #f1f5f9",
  },
  checkLabel: {
    display: "flex",
    alignItems: "center",
    gap: "10px",
    cursor: "pointer",
    flex: 1,
  },
  checkbox: {
    width: "18px",
    height: "18px",
    cursor: "pointer",
  },
  qtyBox: {
    display: "flex",
    alignItems: "center",
    background: "#ffffff",
    borderRadius: "8px",
    padding: "2px",
    border: "1px solid #e2e8f0",
  },
  btnQty: {
    border: "none",
    background: "#f8fafc",
    color: "#334155",
    borderRadius: "6px",
    width: "26px",
    height: "26px",
    fontWeight: "bold",
    cursor: "pointer",
  },
  qtyValue: {
    margin: "0 8px",
    fontSize: "13px",
    fontWeight: "600",
    color: "#334155",
  },
  btnPrimary: {
    color: "#ffffff",
    border: "none",
    padding: "14px",
    width: "100%",
    borderRadius: "12px",
    fontWeight: "600",
    fontSize: "15px",
    cursor: "pointer",
  },
  btnBack: {
    background: "#ffffff",
    color: "#475569",
    border: "1px solid #e2e8f0",
    padding: "10px 14px",
    width: "100%",
    borderRadius: "12px",
    fontWeight: "600",
    cursor: "pointer",
    marginBottom: "16px",
  },
  btnSuccess: {
    background: "#16a34a",
    color: "#ffffff",
    border: "none",
    padding: "14px",
    width: "100%",
    borderRadius: "12px",
    fontWeight: "600",
    fontSize: "15px",
    cursor: "pointer",
    marginTop: "16px",
    boxShadow: "0 4px 12px rgba(22, 163, 74, 0.2)",
  },
  filterContainer: {
    display: "flex",
    gap: "6px",
    marginBottom: "14px",
    padding: "4px",
    borderRadius: "10px",
  },
  btnFilter: {
    flex: 1,
    padding: "8px 4px",
    fontSize: "12px",
    border: "none",
    background: "transparent",
    borderRadius: "8px",
    cursor: "pointer",
    fontWeight: "500",
  },
  btnFilterActive: {
    background: "#ffffff",
    fontWeight: "700",
    boxShadow: "0 1px 4px rgba(0, 0, 0, 0.1)",
  },
  userTag: {
    fontSize: "11px",
    padding: "3px 8px",
    borderRadius: "6px",
    fontWeight: "600",
  },
};
