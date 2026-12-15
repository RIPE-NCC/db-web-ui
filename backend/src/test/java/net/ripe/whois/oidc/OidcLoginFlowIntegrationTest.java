package net.ripe.whois.oidc;

import com.hazelcast.core.HazelcastInstance;
import com.hazelcast.spring.session.BackingMapSession;
import net.ripe.whois.AbstractIntegrationTest;
import net.ripe.whois.config.OidcUtils;
import net.ripe.whois.config.hazelcast.HazelcastOidcSessionRegistry;
import net.ripe.whois.services.SessionEmitterService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Profile;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.util.UriComponentsBuilder;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Map;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.concurrent.atomic.AtomicBoolean;

import static net.ripe.whois.config.hazelcast.HazelcastOAuth2AuthorizedClientService.MAP_NAME;
import static net.ripe.whois.config.hazelcast.HazelcastOidcSessionRegistry.OIDC_SESSIONS_MAP;
import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;
import static org.hamcrest.MatcherAssert.assertThat;
import static org.hamcrest.Matchers.aMapWithSize;
import static org.hamcrest.Matchers.anEmptyMap;
import static org.hamcrest.Matchers.closeTo;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.instanceOf;
import static org.hamcrest.Matchers.is;
import static org.hamcrest.Matchers.not;

@Import(OidcTestConfig.class)
@Profile("test-it")
class OidcLoginFlowIntegrationTest extends AbstractIntegrationTest {

    public static final long EXPECTED_TTL_MS = 28800L; //8 hours

    private static final long TOLERANCE_MS = Duration.ofMinutes(1).toMillis();

    private static final String USER_INFO_URL = "/db-web-ui/api/user-oidc/me";


    @Autowired
    private HazelcastInstance hazelcastInstance;
    @Autowired
    private KeycloakIdPDummyService keycloakIdPDummyService;
    @Autowired
    private SessionEmitterService sessionEmitterService;
    @Autowired
    private AtomicBoolean authorizeShouldFail;

    @AfterEach
    void resetAuthorizeFlag() {
        authorizeShouldFail.set(false);
    }

    @BeforeEach
    void resetCaches() {
        keycloakIdPDummyService.clear();
        hazelcastInstance.getMap(OidcUtils.HTTP_SESSION_CACHE).clear();
        hazelcastInstance.getMap(OIDC_SESSIONS_MAP).clear();
        hazelcastInstance.getMap(MAP_NAME).clear();
    }

    @Test
    void login_sendsPkce_and_populates_all_Caches() {
        // 1. Hit the login-start endpoint anonymously (no bearer token) so we don't
        // interfere with the OAuth2 flow with an unrelated auth header.
        keycloakIdPDummyService.registerUser("test-code", new KeycloakIdPDummyService.FakeUser("test-user", "test-user-name","test.user@example.com", "idp-session-1"));

        final HttpEntity<Void> anonymousRequest = new HttpEntity<>(null, new HttpHeaders());

        final ResponseEntity<String> authStart = get(
                getServerUrl() + "/db-web-ui/oauth2/authorization/keycloak", String.class, anonymousRequest);

        assertThat(authStart.getStatusCode().value(), is(302));
        final String authorizeUrl = authStart.getHeaders().getLocation().toString();

        // 2. The actual regression assertion for the PKCE bug
        assertThat(authorizeUrl, containsString("code_challenge="));
        assertThat(authorizeUrl, containsString("code_challenge_method=S256"));

        // 3. Extract state + session cookie to continue the flow
        final String state = extractQueryParam(authorizeUrl, "state");
        final String sessionCookie = extractSessionCookie(authStart);

        final HttpHeaders callbackHeaders = new HttpHeaders();
        callbackHeaders.add(HttpHeaders.COOKIE, sessionCookie);
        final HttpEntity<Void> callbackRequest = new HttpEntity<>(null, callbackHeaders);

        // 4. Simulate Keycloak's callback with our fake auth code
        final ResponseEntity<String> callback = get(
                getServerUrl() + "/db-web-ui/login/oauth2/code/keycloak?code=test-code&state=" + state, String.class, callbackRequest);

        assertThat(callback.getStatusCode().value(), is(302));

        // 5. Confirm all three Hazelcast caches got populated
        final Map<Object, Object> sessions = hazelcastInstance.getMap(OidcUtils.HTTP_SESSION_CACHE);
        final Map<Object, Object> oidcSessions = hazelcastInstance.getMap(OIDC_SESSIONS_MAP);
        final Map<Object, Object> authorizedClients = hazelcastInstance.getMap(MAP_NAME);

        assertThat(sessions.keySet(), hasSize(1));
        assertThat(oidcSessions.keySet(), hasSize(1));
        assertThat(authorizedClients.keySet(), hasSize(1));
    }

    @Test
    void login_logout_login_again_populates_caches_each_time() {
        // 1. First login: caches are populated and share the same TTL
        keycloakIdPDummyService.registerUser("relogin-code-1",
                new KeycloakIdPDummyService.FakeUser("relogin-user", "relogin-user-name", "relogin@example.com", "idp-sid-relogin-1"));

        final String sessionCookie1 = performFullLoginAndGetSessionCookie("relogin-code-1");
        final String sessionId1 = extractSessionId(sessionCookie1);

        final Map<Object, Object> sessions = hazelcastInstance.getMap(OidcUtils.HTTP_SESSION_CACHE);
        final Map<Object, Object> oidcSessions = hazelcastInstance.getMap(OIDC_SESSIONS_MAP);
        final Map<Object, Object> authorizedClients = hazelcastInstance.getMap(MAP_NAME);

        assertThat(sessions.containsKey(sessionId1), is(true));
        assertThat(oidcSessions.containsKey(sessionId1), is(true));
        assertThat(authorizedClients.keySet(), hasSize(1));
        assertAllCachesHaveSameExpirationTime(sessionId1);

        // 2. Logout: the HTTP session is gone, the authorized client stays (shared per user)
        final HttpHeaders logoutHeaders = new HttpHeaders();
        logoutHeaders.add(HttpHeaders.COOKIE, sessionCookie1);
        final ResponseEntity<String> logout = get(
                getServerUrl() + "/db-web-ui/logout", String.class, new HttpEntity<>(null, logoutHeaders));
        assertThat(logout.getStatusCode().value(), is(302));

        await().atMost(5, TimeUnit.SECONDS).untilAsserted(() -> {
            assertThat(sessions.containsKey(sessionId1), is(false));
        });

        assertThat(authorizedClients.keySet(), hasSize(1)); //Session in authorize service still valid

        // 3. Login again: a new session, with the caches populated and the same TTL again
        keycloakIdPDummyService.registerUser("relogin-code-2",
                new KeycloakIdPDummyService.FakeUser("relogin-user", "relogin-user-name", "relogin@example.com", "idp-sid-relogin-2"));

        final String sessionCookie2 = performFullLoginAndGetSessionCookie("relogin-code-2");
        final String sessionId2 = extractSessionId(sessionCookie2);

        assertThat(sessionId2, not(is(sessionId1)));

        assertThat(sessions.containsKey(sessionId2), is(true));
        assertThat(oidcSessions.containsKey(sessionId2), is(true));
        assertThat(authorizedClients.keySet(), hasSize(1)); // same user, so the same key is reused
        assertAllCachesHaveSameExpirationTime(sessionId2);
    }

    @Test
    void silent_login_failure_redirects_to_next_with_market() {
        final HttpEntity<Void> anonymousRequest = new HttpEntity<>(null, new HttpHeaders());
        final String nextUrl = getServerUrl() + "/db-web-ui/syncupdates";

        final String silentLoginUrl = UriComponentsBuilder.fromUriString(getServerUrl() + "/db-web-ui/oauth2/authorization/keycloak")
                .queryParam("silent", "true")
                .queryParam("next", nextUrl) // raw, undecoded value — builder encodes it exactly once
                .build()
                .toUriString();

        final ResponseEntity<String> authStart = get(
                silentLoginUrl, String.class, anonymousRequest);

        final String authorizeUrl = authStart.getHeaders().getLocation().toString();
        assertThat(authorizeUrl, containsString("prompt=none"));

        final String state = extractQueryParam(authorizeUrl, "state");
        final String sessionCookie = extractSessionCookie(authStart);

        final HttpHeaders headers = new HttpHeaders();
        headers.add(HttpHeaders.COOKIE, sessionCookie);

        final String callbackUrl = UriComponentsBuilder.fromUriString(getServerUrl() + "/db-web-ui/login/oauth2/code/keycloak")
                .queryParam("error", "login_required")
                .queryParam("state", state)
                .toUriString();

        final ResponseEntity<String> callback = get(
                callbackUrl, String.class, new HttpEntity<>(null, headers));

        final String finalRedirect = callback.getHeaders().getLocation().toString();

        assertThat(finalRedirect, containsString("/db-web-ui/syncupdates"));
        assertThat(finalRedirect, containsString("silentLoginFailed=true"));
    }

    @Test
    void subscribe_while_connected_then_cache_expires_triggers_push_event() throws Exception {
        keycloakIdPDummyService.registerUser("expiry-test-code",
                new KeycloakIdPDummyService.FakeUser("expiry-user", "expiry-user-name", "expiry@example.com", "idp-sid-expiry"));

        final String sessionCookie = performFullLoginAndGetSessionCookie("expiry-test-code");
        final String sessionId = extractSessionId(sessionCookie);

        final HttpClient client = HttpClient.newHttpClient();
        final HttpRequest sseRequest = HttpRequest.newBuilder()
                .uri(URI.create(getServerUrl() + "/db-web-ui/api/session/events"))
                .header(HttpHeaders.COOKIE, sessionCookie)
                .GET()
                .build();

        var future = client.sendAsync(sseRequest, HttpResponse.BodyHandlers.ofString());

        await().atMost(5, TimeUnit.SECONDS)
                .pollInterval(50, TimeUnit.MILLISECONDS)
                .until(() -> sessionEmitterService.hasActiveEmitter(sessionId));

        // Now force expiry while the connection is confirmed open.
        hazelcastInstance.getMap(HazelcastOidcSessionRegistry.OIDC_SESSIONS_MAP)
                .setTtl(sessionId, 1, TimeUnit.SECONDS);

        final HttpResponse<String> response = future.get(10, TimeUnit.SECONDS);

        assertThat(response.body(), containsString("session-expired"));
        assertThat(((Map<Object, Object>) hazelcastInstance.getMap(HazelcastOidcSessionRegistry.OIDC_SESSIONS_MAP))
                .containsKey(sessionId), is(false));
    }

    @Test
    void subscribe_after_cache_already_expired_triggers_immediate_expiration_event() throws Exception {
        keycloakIdPDummyService.registerUser("expiry-test-code-2",
                new KeycloakIdPDummyService.FakeUser("expiry-user-2", "expiry-user-name-2", "expiry2@example.com", "idp-sid-expiry-2"));

        final String sessionCookie = performFullLoginAndGetSessionCookie("expiry-test-code-2");
        final String sessionId = extractSessionId(sessionCookie);

        // Force expiry BEFORE subscribing at all.
        hazelcastInstance.getMap(OIDC_SESSIONS_MAP).setTtl(sessionId, 1, TimeUnit.SECONDS);
        // Give Hazelcast a moment to actually evict the entry — TTL eviction isn't instantaneous.
        Thread.sleep(1500);

        assertThat(((Map<Object, Object>) hazelcastInstance.getMap(OIDC_SESSIONS_MAP)).containsKey(sessionId), is(false));

        final HttpClient client = HttpClient.newHttpClient();
        final HttpRequest sseRequest = HttpRequest.newBuilder()
                .uri(URI.create(getServerUrl() + "/db-web-ui/api/session/events"))
                .header(HttpHeaders.COOKIE, sessionCookie)
                .GET()
                .build();

        // Subscribing now should get the event immediately, synchronously in this same
        // response, rather than depending on any future push.
        final HttpResponse<String> response = client.send(sseRequest, HttpResponse.BodyHandlers.ofString());

        assertThat(response.body(), containsString("session-expired"));
    }

    @Test
    void two_users_produce_two_separate_cacheEntries() {
        keycloakIdPDummyService.registerUser("user1-code",
                new KeycloakIdPDummyService.FakeUser("user-one", "user-name-one", "one@example.com", "idp-sid-1"));
        keycloakIdPDummyService.registerUser("user2-code",
                new KeycloakIdPDummyService.FakeUser("user-two", "user-two-name", "two@example.com", "idp-sid-2"));

        performFullLoginAndGetSessionCookie("user1-code");
        performFullLoginAndGetSessionCookie("user2-code");

        final Map<Object, Object> sessions = hazelcastInstance.getMap(OidcUtils.HTTP_SESSION_CACHE);
        final Map<Object, Object> oidcSessions = hazelcastInstance.getMap(OIDC_SESSIONS_MAP);
        final Map<Object, Object> authorizedClients = hazelcastInstance.getMap(MAP_NAME);

        assertThat(sessions).hasSize(2);
        assertThat(oidcSessions).hasSize(2);
        assertThat(authorizedClients).hasSize(2); // keyed by registrationId:principalName — confirms different keys for different users
    }

    @Test
    void backChannelLogout_removes_session_from_caches_and_expires() throws ExecutionException, InterruptedException,
            TimeoutException {

        keycloakIdPDummyService.registerUser("bcl-test-code",
                new KeycloakIdPDummyService.FakeUser("bcl-user", "bcl-user-name", "bcl@example.com", "idp-sid-bcl"));

        final String sessionCookie = performFullLoginAndGetSessionCookie("bcl-test-code");
        final String sessionId = extractSessionId(sessionCookie);

        final HttpClient client = HttpClient.newHttpClient();
        final HttpRequest sseRequest = HttpRequest.newBuilder()
                .uri(URI.create(getServerUrl() + "/db-web-ui/api/session/events"))
                .header(HttpHeaders.COOKIE, sessionCookie)
                .GET()
                .build();
        var future = client.sendAsync(sseRequest, HttpResponse.BodyHandlers.ofString());
        await().atMost(5, TimeUnit.SECONDS)
                .pollInterval(50, TimeUnit.MILLISECONDS)
                .until(() -> sessionEmitterService.hasActiveEmitter(sessionId));

        // Sanity check: session genuinely exists in all three caches before logout
        assertThat((Map<Object, Object>) hazelcastInstance.getMap(OidcUtils.HTTP_SESSION_CACHE), aMapWithSize(1));
        assertThat((Map<Object, Object>) hazelcastInstance.getMap(OIDC_SESSIONS_MAP), aMapWithSize(1));
        assertThat((Map<Object, Object>) hazelcastInstance.getMap(MAP_NAME), aMapWithSize(1));

        final String logoutToken = TestJwtSupport.logoutToken(
                "http://localhost:" + testJwksServer.getPort() + "/realms/ripe-ncc",
                "bcl-user",
                "idp-sid-bcl");

        final String rawBody = "logout_token=" + java.net.URLEncoder.encode(logoutToken, StandardCharsets.UTF_8);

        final HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_FORM_URLENCODED);

        final HttpEntity<String> entity = new HttpEntity<>(rawBody, headers);

        final ResponseEntity<String> logoutResponse = post(
                getServerUrl() + "/db-web-ui/logout/connect/back-channel/keycloak", String.class, entity);

        assertThat(logoutResponse.getStatusCode().value(), is(200));

        final HttpResponse<String> response = future.get(10, TimeUnit.SECONDS);

        assertThat(response.body(), containsString("session-closed"));
        // Confirm the REAL caches were actually cleared as a result
        assertThat((Map<Object, Object>) hazelcastInstance.getMap(OidcUtils.HTTP_SESSION_CACHE), anEmptyMap());
        // Back-channel logout just removes session specific cache
        //assertThat((Map<Object, Object>) hazelcastInstance.getMap(MAP_NAME), anEmptyMap());
        assertThat((Map<Object, Object>) hazelcastInstance.getMap(OIDC_SESSIONS_MAP), anEmptyMap());
    }

    @Test
    void wrong_registry_call_should_400() {
        final HttpEntity<Void> anonymousRequest = new HttpEntity<>(null, new HttpHeaders());

        final ResponseEntity<String> response = get(
                getServerUrl() + "/db-web-ui/oauth2/authorization/wrongRegistry", String.class, anonymousRequest);

        assertThat(response.getStatusCode().value(), is(400));
        assertThat(response.getBody(), containsString("/db-web-ui/oauth2/authorization/wrongRegistry"));
    }

    // Simulate IdP Outages
    @Test
    void idp_timeout_during_token_exchange_redirects_without_login_and_clears_caches() {
        keycloakIdPDummyService.registerTimeout("timeout-code");

        final HttpEntity<Void> anonymousRequest = new HttpEntity<>(null, new HttpHeaders());
        final ResponseEntity<String> authStart = get(
                getServerUrl() + "/db-web-ui/oauth2/authorization/keycloak", String.class, anonymousRequest);

        final String authorizeUrl = authStart.getHeaders().getLocation().toString();
        final String state = extractQueryParam(authorizeUrl, "state");
        final String sessionCookie = extractSessionCookie(authStart);

        final HttpHeaders callbackHeaders = new HttpHeaders();
        callbackHeaders.add(HttpHeaders.COOKIE, sessionCookie);

        final URI callbackUri = UriComponentsBuilder.fromUriString(getServerUrl() + "/db-web-ui/login/oauth2/code/keycloak")
                .queryParam("code", "timeout-code")
                .queryParam("state", state)
                .build()
                .toUri();

        final ResponseEntity<String> callback = get(
                callbackUri, String.class, new HttpEntity<>(null, callbackHeaders));

        // An IdP outage during token exchange should NOT dead-end on /login?error —
        // it should route the user back to the app (next, or /query) unauthenticated,
        // flagged with loginUnavailable=true, rather than blocking them entirely.
        assertThat(callback.getStatusCode().value(), is(302));
        final String redirect = callback.getHeaders().getLocation().toString();
        assertThat(redirect, containsString("/query"));
        assertThat(redirect, containsString("loginUnavailable=true"));

        // Confirm the failed exchange never populated the post-login caches.
        assertThat((Map<Object, Object>) hazelcastInstance.getMap(OIDC_SESSIONS_MAP), anEmptyMap());
        assertThat((Map<Object, Object>) hazelcastInstance.getMap(MAP_NAME), anEmptyMap());
    }

    @Test
    void authorized_request_when_idp_unreachable_returns_unauthorized() {
        keycloakIdPDummyService.registerUser("idp-down-code",
                new KeycloakIdPDummyService.FakeUser("idp-down-user", "idp-down-name", "idp-down@example.com", "idp-sid-down"));

        // Log in normally first — succeeds, since login doesn't consult
        // authorizedClientManager at all
        final String sessionCookie = performFullLoginAndGetSessionCookie("idp-down-code");

        // Now simulate the IdP being unreachable on a subsequent authorize()/refresh call.
        authorizeShouldFail.set(true);

        final HttpHeaders headers = new HttpHeaders();
        headers.add(HttpHeaders.COOKIE, sessionCookie);

        final ResponseEntity<String> response = get(
                getServerUrl() + "/db-web-ui/api/ba-apps/resources/ORG-TST3-RIPE/192.0.0.0/20", String.class, new HttpEntity<>(null, headers));

        assertThat(response.getStatusCode().value(), is(401));
    }

    @Test
    void authorized_request_when_idp_recovers_succeeds_again() {
        keycloakIdPDummyService.registerUser("idp-recovers-code",
                new KeycloakIdPDummyService.FakeUser("idp-recovers-user", "idp-recovers-name", "idp-recovers@example.com","idp-sid-recovers"));

        final String sessionCookie = performFullLoginAndGetSessionCookie("idp-recovers-code");

        mock("/api/user/info?clientIp=127.0.0.1", getResource("mock/user-info.json"));
        mock("/resource-services/member-resources/7347", getResource("mock/member-resources-7347.json"));

        final HttpHeaders headers = new HttpHeaders();
        headers.add(HttpHeaders.COOKIE, sessionCookie);
        final HttpEntity<Void> authenticatedRequest = new HttpEntity<>(null, headers);

        // First: IdP is down, request should fail.
        authorizeShouldFail.set(true);
        final ResponseEntity<String> failedResponse = get(
                getServerUrl() + "/db-web-ui/api/ba-apps/resources/ORG-TST3-RIPE/192.0.0.0/20", String.class, authenticatedRequest);
        assertThat(failedResponse.getStatusCode().value(), is(401));

        // IdP recovers — the same session should now work again without re-login.
        authorizeShouldFail.set(false);
        final ResponseEntity<String> recoveredResponse = get(
                getServerUrl() + "/db-web-ui/api/ba-apps/resources/ORG-TST3-RIPE/192.0.0.0/20", String.class, authenticatedRequest);
        assertThat(recoveredResponse.getStatusCode().value(), is(200));
    }

    @Test
    void session_should_have_eight_hour_max_inactive_interval() {
        keycloakIdPDummyService.registerUser("timeout-test-code",
                new KeycloakIdPDummyService.FakeUser("timeout-user", "timeout-user-name", "timeout@example.com", "idp-sid-timeout"));

        final String sessionCookie = performFullLoginAndGetSessionCookie("timeout-test-code");
        final String sessionId = extractSessionId(sessionCookie);

        final Object rawValue = hazelcastInstance.getMap(OidcUtils.HTTP_SESSION_CACHE).get(sessionId);

        assertThat(rawValue, instanceOf(BackingMapSession.class));
        final BackingMapSession session = (BackingMapSession) rawValue;

        assertThat(session.getMaxInactiveInterval().getSeconds(), is(EXPECTED_TTL_MS));
    }

    @Test
    void authentication_failure_redirects_to_error_page_with_idp_error(){
        final HttpEntity<Void> anonymousRequest = new HttpEntity<>(null, new HttpHeaders());

        final ResponseEntity<String> authStart = get(
                getServerUrl() + "/db-web-ui/oauth2/authorization/keycloak", String.class, anonymousRequest);

        final String authorizeUrl = authStart.getHeaders().getLocation().toString();
        final String state = extractQueryParam(authorizeUrl, "state");
        final String sessionCookie = extractSessionCookie(authStart);

        final HttpHeaders callbackHeaders = new HttpHeaders();
        callbackHeaders.add(HttpHeaders.COOKIE, sessionCookie);

        // "unregistered-code" was never registered with keycloakIdPDummyService,
        // so the token exchange will throw — a genuine, unclassified failure.
        final URI callbackUri = UriComponentsBuilder.fromUriString(getServerUrl() + "/db-web-ui/login/oauth2/code/keycloak")
                .queryParam("code", "unregistered-code")
                .queryParam("state", state)
                .build()
                .toUri();

        final ResponseEntity<String> callback = get(
                callbackUri, String.class, new HttpEntity<>(null, callbackHeaders));

        assertThat(callback.getStatusCode().value(), is(302));

        final String redirectLocation = callback.getHeaders().getLocation().toString();

        assertThat(redirectLocation, containsString("/db-web-ui/error"));
        assertThat(redirectLocation, containsString("idpError"));
        assertThat(redirectLocation, not(containsString("silentLoginFailed")));
        assertThat(redirectLocation, not(containsString("loginError")));
    }

    // Test Oidc user return.
    @Test
    void user_info_returns_internal_error_when_user_has_no_email() {
        keycloakIdPDummyService.registerUser("no-email-code",
                new KeycloakIdPDummyService.FakeUser("no-email-user", "idp-name-no-email", null, "idp-sid-no-email"));

        final String sessionCookie = performFullLoginAndGetSessionCookie("no-email-code");

        final ResponseEntity<String> response = getOidcMe(sessionCookie);

        assertThat(response.getStatusCode().value(), is(500));
        assertThat(response.getBody(), containsString("A required field is empty"));
    }

    @Test
    void user_info_returns_OK_when_user_has_no_name() {
        keycloakIdPDummyService.registerUser("no-name-code",
                new KeycloakIdPDummyService.FakeUser("idp-subject-no-email", null,"no-name@test.net", "idp-sid-no-name"));

        final String sessionCookie = performFullLoginAndGetSessionCookie("no-name-code");

        final ResponseEntity<String> response = getOidcMe(sessionCookie);

        assertThat(response.getStatusCode().value(), is(200));
    }


    private ResponseEntity<String> getOidcMe(final String sessionCookie) {
        final HttpHeaders headers = new HttpHeaders();
        headers.add(HttpHeaders.COOKIE, sessionCookie);
        return get(getServerUrl() + USER_INFO_URL, String.class, new HttpEntity<>(null, headers));
    }

    private void assertAllCachesHaveSameExpirationTime(final String sessionId) {
        final Object clientKey = hazelcastInstance.getMap(MAP_NAME).keySet().iterator().next();

        final long httpSessionExpiration = expirationOf(OidcUtils.HTTP_SESSION_CACHE, sessionId);
        final long oidcSessionExpiration = expirationOf(OIDC_SESSIONS_MAP, sessionId);
        final long authorizedClientExpiration = expirationOf(MAP_NAME, clientKey);

        assertThat((double) oidcSessionExpiration, is(closeTo(httpSessionExpiration, TOLERANCE_MS)));
        assertThat((double) authorizedClientExpiration, is(closeTo(httpSessionExpiration, TOLERANCE_MS)));
    }

    private long expirationOf(final String mapName, final Object key) {
        return hazelcastInstance.getMap(mapName).getEntryView(key).getExpirationTime();
    }
}
