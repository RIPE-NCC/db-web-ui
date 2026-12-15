package net.ripe.whois.web.api.user;

import jakarta.ws.rs.core.MediaType;
import net.ripe.whois.AbstractIntegrationTest;
import net.ripe.whois.oidc.KeycloakIdPDummyService;
import net.ripe.whois.oidc.OidcTestConfig;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;

import java.io.IOException;

import static org.hamcrest.MatcherAssert.assertThat;
import static org.hamcrest.Matchers.is;

@Import(OidcTestConfig.class)
public class UserControllerIntegrationTest extends AbstractIntegrationTest {

    @Autowired
    private KeycloakIdPDummyService keycloakIdPDummyService;

    @BeforeEach
    public void setup() throws IOException {
        keycloakIdPDummyService.registerUser("authorised",
                new KeycloakIdPDummyService.FakeUser("ba-apps-user", "ba-apps-user-name","ba-apps@example.com", "idp-sid-ba-apps"));
    }

    @Test
    public void get_maintainers_success() {
        mock("/api/user/info?clientIp=127.0.0.1", getResource("mock/user-info.json"));
        mock("/api/user/7bc1fcd3-cba2-4fa1-b9d9-215caa9e3346/maintainers?clientIp=127.0.0.1", getResource("mock/user-info-maintainers.xml"), MediaType.APPLICATION_XML, HttpStatus.OK.value());

        final ResponseEntity<String> response = get("/db-web-ui/api/user/mntners", String.class);

        assertThat(response.getBody(), is(
                "[{" +
                        "\"mine\":true," +
                        "\"auth\":[\"SSO\"]," +
                        "\"type\":\"mntner\"," +
                        "\"key\":\"TST14-RIPE\"" +
                        "}]"));
        assertThat(response.getStatusCode(), is(HttpStatus.OK));
    }

    @Test
    public void get_maintainers_invalid_token() {
        mock("/api/user/info?clientIp=127.0.0.1", "", MediaType.APPLICATION_JSON, HttpStatus.UNAUTHORIZED.value());

        final ResponseEntity<String> response = get("/db-web-ui/api/user/mntners", String.class, invalidOAuth2Client());

        assertThat(response.getStatusCode(), is(HttpStatus.UNAUTHORIZED));
    }
}
