package net.ripe.whois.web.api.user;

import org.apache.commons.lang3.StringUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.security.Principal;
import java.util.HashMap;
import java.util.Map;

@RestController
@RequestMapping("/api/user-oidc")
public class UserControllerOidc {

    private static final Logger LOGGER = LoggerFactory.getLogger(UserControllerOidc.class);

    @GetMapping("me")
    public ResponseEntity<Map<String, Object>> me(
            @AuthenticationPrincipal OidcUser user) {

        if (user == null) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED).build();
        }

        final String name = user.getFullName();
        final String email = user.getEmail();
        final String username = user.getPreferredUsername();
        final String photo = user.getClaimAsString("ripe_user_id");

        if (StringUtils.isEmpty(email) || StringUtils.isEmpty(photo)) {
            LOGGER.error("Failed to retrieve email or photo from OIDC user: {}", user);
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body(Map.of("error", "A required field is empty"));
        }

        final Map<String, Object> body = new HashMap<>();
        body.put("name", StringUtils.isEmpty(name) ? "" : name);
        body.put("email", email);
        body.put("username", StringUtils.isEmpty(username) ? "" : username);
        body.put("photo", photo);

        return ResponseEntity.ok(body);
    }


    @GetMapping("info")
    public boolean user(Principal principal) {
        return principal != null;
    }
}
