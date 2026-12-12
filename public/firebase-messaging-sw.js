/* Firebase Cloud Messaging service worker.
   Replace the values below with the CRYO Web app config from Firebase.
   These web config values identify the app; never put service-account secrets here. */
importScripts("https://www.gstatic.com/firebasejs/12.6.0/firebase-app-compat.js");
importScripts("https://www.gstatic.com/firebasejs/12.6.0/firebase-messaging-compat.js");

firebase.initializeApp({
  apiKey: "AIzaSyBceoGm9EwcJ4JpvAr3kNYp_HJ_ODdKahA",
  authDomain: "cryo-notifications.firebaseapp.com",
  projectId: "cryo-notifications",
  storageBucket: "cryo-notifications.firebasestorage.app",
  messagingSenderId: "646072728234",
  appId: "1:646072728234:web:58ea19326c77f13f822ed3"
});

const messaging = firebase.messaging();

messaging.onBackgroundMessage((payload) => {
  // FCM automatically displays notification payloads in the background.
  // Only create a notification here for data-only messages to avoid duplicates.
  if (payload.notification) return;
  const title = payload.data?.title || "CRYO";
  const options = {
    body: payload.data?.body || "You have a new notification.",
    icon: "/favicon.svg",
    data: payload.data || {}
  };
  self.registration.showNotification(title, options);
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(clients.openWindow("/"));
});
