#!/bin/bash

# PomoMate-ByteRTC Security Check Script
# This script performs comprehensive security checks for the application

set -euo pipefail

# Configuration
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(dirname "$SCRIPT_DIR")"
LOG_FILE="${PROJECT_ROOT}/logs/security-check.log"
REPORT_FILE="${PROJECT_ROOT}/security-report.json"

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
PURPLE='\033[0;35m'
NC='\033[0m' # No Color

# Security check configuration
VERBOSE=false
QUIET=false
SAVE_LOGS=false
GENERATE_REPORT=false
FIX_ISSUES=false
CHECK_DEPENDENCIES=true
CHECK_CODE=true
CHECK_CONFIG=true
CHECK_DOCKER=true
CHECK_NETWORK=true
CHECK_PERMISSIONS=true
SEVERITY_THRESHOLD="medium"

# Exit codes
EXIT_SUCCESS=0
EXIT_SECURITY_ISSUES=1
EXIT_CRITICAL_ISSUES=2
EXIT_CONFIG_ERROR=3
EXIT_TOOL_MISSING=4

# Security findings
declare -a FINDINGS=()
declare -a CRITICAL_FINDINGS=()
declare -a HIGH_FINDINGS=()
declare -a MEDIUM_FINDINGS=()
declare -a LOW_FINDINGS=()
declare -a INFO_FINDINGS=()

# Function to print usage
usage() {
    cat << EOF
Usage: $0 [OPTIONS]

PomoMate-ByteRTC Security Check Script

OPTIONS:
    -h, --help              Show this help message
    -v, --verbose           Enable verbose output
    -q, --quiet             Suppress output (except errors)
    -l, --log               Save logs to file
    -r, --report            Generate JSON security report
    -f, --fix               Attempt to fix issues automatically
    
    --no-deps               Skip dependency security checks
    --no-code               Skip code security checks
    --no-config             Skip configuration security checks
    --no-docker             Skip Docker security checks
    --no-network            Skip network security checks
    --no-permissions        Skip file permissions checks
    
    --severity LEVEL        Minimum severity to report (critical|high|medium|low|info)

EXAMPLES:
    $0                      Run all security checks
    $0 -v -r               Verbose output with JSON report
    $0 --no-deps --no-docker  Skip dependency and Docker checks
    $0 --severity high      Only report high and critical issues
    $0 -f                   Fix issues automatically

EXIT CODES:
    0   No security issues found
    1   Security issues found
    2   Critical security issues found
    3   Configuration error
    4   Required tools missing

EOF
}

# Function to log messages
log() {
    local level="$1"
    shift
    local message="$*"
    local timestamp=$(date '+%Y-%m-%d %H:%M:%S')
    
    if [[ "$SAVE_LOGS" == "true" ]]; then
        mkdir -p "$(dirname "$LOG_FILE")"
        echo "[$timestamp] [$level] $message" >> "$LOG_FILE"
    fi
    
    if [[ "$QUIET" != "true" ]]; then
        case "$level" in
            "INFO")
                echo -e "${BLUE}[INFO]${NC} $message"
                ;;
            "WARN")
                echo -e "${YELLOW}[WARN]${NC} $message"
                ;;
            "ERROR")
                echo -e "${RED}[ERROR]${NC} $message" >&2
                ;;
            "SUCCESS")
                echo -e "${GREEN}[SUCCESS]${NC} $message"
                ;;
            "CRITICAL")
                echo -e "${RED}[CRITICAL]${NC} $message" >&2
                ;;
            "HIGH")
                echo -e "${RED}[HIGH]${NC} $message"
                ;;
            "MEDIUM")
                echo -e "${YELLOW}[MEDIUM]${NC} $message"
                ;;
            "LOW")
                echo -e "${BLUE}[LOW]${NC} $message"
                ;;
            "DEBUG")
                if [[ "$VERBOSE" == "true" ]]; then
                    echo -e "${PURPLE}[DEBUG]${NC} $message"
                fi
                ;;
        esac
    fi
}

# Function to check if a command exists
command_exists() {
    command -v "$1" >/dev/null 2>&1
}

# Function to add security finding
add_finding() {
    local severity="$1"
    local title="$2"
    local description="$3"
    local file="${4:-}"
    local line="${5:-}"
    local recommendation="${6:-}"
    
    local finding="{\"severity\":\"$severity\",\"title\":\"$title\",\"description\":\"$description\",\"file\":\"$file\",\"line\":\"$line\",\"recommendation\":\"$recommendation\",\"timestamp\":\"$(date -Iseconds)\"}"
    
    FINDINGS+=("$finding")
    
    case "$severity" in
        "critical")
            CRITICAL_FINDINGS+=("$finding")
            log "CRITICAL" "$title: $description"
            ;;
        "high")
            HIGH_FINDINGS+=("$finding")
            log "HIGH" "$title: $description"
            ;;
        "medium")
            MEDIUM_FINDINGS+=("$finding")
            log "MEDIUM" "$title: $description"
            ;;
        "low")
            LOW_FINDINGS+=("$finding")
            log "LOW" "$title: $description"
            ;;
        "info")
            INFO_FINDINGS+=("$finding")
            log "INFO" "$title: $description"
            ;;
    esac
    
    if [[ "$VERBOSE" == "true" && -n "$file" ]]; then
        log "DEBUG" "  File: $file"
        if [[ -n "$line" ]]; then
            log "DEBUG" "  Line: $line"
        fi
        if [[ -n "$recommendation" ]]; then
            log "DEBUG" "  Recommendation: $recommendation"
        fi
    fi
}

# Function to check required tools
check_required_tools() {
    log "INFO" "Checking required security tools..."
    
    local missing_tools=()
    local optional_tools=()
    
    # Required tools
    local required=("grep" "find" "awk" "sed")
    for tool in "${required[@]}"; do
        if ! command_exists "$tool"; then
            missing_tools+=("$tool")
        fi
    done
    
    # Optional but recommended tools
    local optional=("npm" "yarn" "docker" "git" "jq" "openssl" "netstat" "ss" "lsof")
    for tool in "${optional[@]}"; do
        if ! command_exists "$tool"; then
            optional_tools+=("$tool")
        fi
    done
    
    if [[ ${#missing_tools[@]} -gt 0 ]]; then
        log "ERROR" "Missing required tools: ${missing_tools[*]}"
        return $EXIT_TOOL_MISSING
    fi
    
    if [[ ${#optional_tools[@]} -gt 0 && "$VERBOSE" == "true" ]]; then
        log "WARN" "Missing optional tools (some checks will be skipped): ${optional_tools[*]}"
    fi
    
    log "SUCCESS" "Required tools check passed"
    return $EXIT_SUCCESS
}

# Function to check dependency vulnerabilities
check_dependency_vulnerabilities() {
    if [[ "$CHECK_DEPENDENCIES" != "true" ]]; then
        return $EXIT_SUCCESS
    fi
    
    log "INFO" "Checking dependency vulnerabilities..."
    
    # Check npm vulnerabilities
    if [[ -f "$PROJECT_ROOT/package.json" ]] && command_exists "npm"; then
        log "DEBUG" "Running npm audit..."
        
        local npm_audit_output
        if npm_audit_output=$(cd "$PROJECT_ROOT" && npm audit --json 2>/dev/null); then
            if command_exists "jq"; then
                local vulnerabilities=$(echo "$npm_audit_output" | jq -r '.vulnerabilities // {} | length')
                
                if [[ "$vulnerabilities" -gt 0 ]]; then
                    log "WARN" "Found $vulnerabilities npm vulnerabilities"
                    
                    # Parse vulnerabilities
                    echo "$npm_audit_output" | jq -r '.vulnerabilities // {} | to_entries[] | select(.value.severity) | "\(.value.severity)|\(.key)|\(.value.title // "No title")|\(.value.url // "")"' | while IFS='|' read -r severity package title url; do
                        add_finding "$severity" "Vulnerable npm package: $package" "$title" "package.json" "" "Update package or find alternative. See: $url"
                    done
                else
                    log "SUCCESS" "No npm vulnerabilities found"
                fi
            else
                log "WARN" "jq not available, cannot parse npm audit results"
            fi
        else
            log "WARN" "npm audit failed or no package.json found"
        fi
    fi
    
    # Check yarn vulnerabilities
    if [[ -f "$PROJECT_ROOT/yarn.lock" ]] && command_exists "yarn"; then
        log "DEBUG" "Running yarn audit..."
        
        if yarn audit --json >/dev/null 2>&1; then
            log "SUCCESS" "No yarn vulnerabilities found"
        else
            log "WARN" "Yarn audit found issues (run 'yarn audit' for details)"
            add_finding "medium" "Yarn audit issues" "Yarn audit found potential vulnerabilities" "yarn.lock" "" "Run 'yarn audit' and update packages"
        fi
    fi
    
    # Check for known vulnerable packages
    local vulnerable_packages=("lodash@<4.17.21" "moment@<2.29.2" "axios@<0.21.2" "express@<4.17.3")
    
    if [[ -f "$PROJECT_ROOT/package.json" ]]; then
        for vuln_pkg in "${vulnerable_packages[@]}"; do
            local pkg_name=$(echo "$vuln_pkg" | cut -d'@' -f1)
            local version_constraint=$(echo "$vuln_pkg" | cut -d'@' -f2)
            
            if grep -q "\"$pkg_name\"" "$PROJECT_ROOT/package.json"; then
                add_finding "medium" "Potentially vulnerable package: $pkg_name" "Package $pkg_name may be vulnerable" "package.json" "" "Check version and update if needed: $version_constraint"
            fi
        done
    fi
}

# Function to check code security issues
check_code_security() {
    if [[ "$CHECK_CODE" != "true" ]]; then
        return $EXIT_SUCCESS
    fi
    
    log "INFO" "Checking code security issues..."
    
    # Check for hardcoded secrets
    log "DEBUG" "Checking for hardcoded secrets..."
    
    local secret_patterns=(
        "password\s*=\s*['\"][^'\"]{8,}['\"]"
        "api[_-]?key\s*=\s*['\"][^'\"]{16,}['\"]"
        "secret\s*=\s*['\"][^'\"]{16,}['\"]"
        "token\s*=\s*['\"][^'\"]{16,}['\"]"
        "private[_-]?key\s*=\s*['\"][^'\"]{32,}['\"]"
        "access[_-]?key\s*=\s*['\"][^'\"]{16,}['\"]"
        "-----BEGIN\s+(RSA\s+)?PRIVATE\s+KEY-----"
        "sk-[a-zA-Z0-9]{32,}"
        "xox[baprs]-[a-zA-Z0-9-]+"
        "ghp_[a-zA-Z0-9]{36}"
    )
    
    for pattern in "${secret_patterns[@]}"; do
        while IFS=: read -r file line content; do
            if [[ -n "$file" && -n "$line" ]]; then
                add_finding "critical" "Hardcoded secret detected" "Potential hardcoded secret found: ${content:0:50}..." "$file" "$line" "Remove hardcoded secrets and use environment variables"
            fi
        done < <(find "$PROJECT_ROOT" -type f \( -name "*.js" -o -name "*.ts" -o -name "*.json" -o -name "*.env*" \) ! -path "*/node_modules/*" ! -path "*/.git/*" -exec grep -Hn -i -E "$pattern" {} \; 2>/dev/null || true)
    done
    
    # Check for SQL injection vulnerabilities
    log "DEBUG" "Checking for SQL injection vulnerabilities..."
    
    local sql_patterns=(
        "query\s*\(\s*['\"][^'\"]*\+.*['\"]"
        "execute\s*\(\s*['\"][^'\"]*\+.*['\"]"
        "\$\{.*\}.*SELECT|INSERT|UPDATE|DELETE"
        "SELECT.*\+.*FROM"
        "INSERT.*\+.*INTO"
        "UPDATE.*\+.*SET"
        "DELETE.*\+.*FROM"
    )
    
    for pattern in "${sql_patterns[@]}"; do
        while IFS=: read -r file line content; do
            if [[ -n "$file" && -n "$line" ]]; then
                add_finding "high" "Potential SQL injection" "Possible SQL injection vulnerability: ${content:0:50}..." "$file" "$line" "Use parameterized queries or ORM"
            fi
        done < <(find "$PROJECT_ROOT" -type f \( -name "*.js" -o -name "*.ts" \) ! -path "*/node_modules/*" ! -path "*/.git/*" -exec grep -Hn -i -E "$pattern" {} \; 2>/dev/null || true)
    done
    
    # Check for XSS vulnerabilities
    log "DEBUG" "Checking for XSS vulnerabilities..."
    
    local xss_patterns=(
        "innerHTML\s*=\s*.*\+"
        "outerHTML\s*=\s*.*\+"
        "document\.write\s*\("
        "eval\s*\("
        "setTimeout\s*\(\s*['\"][^'\"]*\+.*['\"]"
        "setInterval\s*\(\s*['\"][^'\"]*\+.*['\"]"
        "dangerouslySetInnerHTML"
    )
    
    for pattern in "${xss_patterns[@]}"; do
        while IFS=: read -r file line content; do
            if [[ -n "$file" && -n "$line" ]]; then
                add_finding "high" "Potential XSS vulnerability" "Possible XSS vulnerability: ${content:0:50}..." "$file" "$line" "Sanitize user input and use safe DOM manipulation"
            fi
        done < <(find "$PROJECT_ROOT" -type f \( -name "*.js" -o -name "*.ts" -o -name "*.jsx" -o -name "*.tsx" \) ! -path "*/node_modules/*" ! -path "*/.git/*" -exec grep -Hn -i -E "$pattern" {} \; 2>/dev/null || true)
    done
    
    # Check for insecure random number generation
    log "DEBUG" "Checking for insecure random number generation..."
    
    while IFS=: read -r file line content; do
        if [[ -n "$file" && -n "$line" ]]; then
            add_finding "medium" "Insecure random number generation" "Math.random() is not cryptographically secure: ${content:0:50}..." "$file" "$line" "Use crypto.randomBytes() or crypto.getRandomValues() for security-sensitive operations"
        fi
    done < <(find "$PROJECT_ROOT" -type f \( -name "*.js" -o -name "*.ts" \) ! -path "*/node_modules/*" ! -path "*/.git/*" -exec grep -Hn "Math\.random()" {} \; 2>/dev/null || true)
    
    # Check for console.log in production code
    log "DEBUG" "Checking for console.log statements..."
    
    while IFS=: read -r file line content; do
        if [[ -n "$file" && -n "$line" && ! "$file" =~ (test|spec|debug) ]]; then
            add_finding "low" "Console.log in production code" "Console.log statement found: ${content:0:50}..." "$file" "$line" "Remove console.log statements from production code"
        fi
    done < <(find "$PROJECT_ROOT" -type f \( -name "*.js" -o -name "*.ts" \) ! -path "*/node_modules/*" ! -path "*/.git/*" ! -path "*/test/*" ! -path "*/tests/*" -exec grep -Hn "console\.log" {} \; 2>/dev/null || true)
    
    # Check for TODO/FIXME comments that might indicate security issues
    log "DEBUG" "Checking for security-related TODO/FIXME comments..."
    
    local security_todo_patterns=(
        "TODO.*security"
        "FIXME.*security"
        "TODO.*auth"
        "FIXME.*auth"
        "TODO.*encrypt"
        "FIXME.*encrypt"
        "TODO.*sanitiz"
        "FIXME.*sanitiz"
    )
    
    for pattern in "${security_todo_patterns[@]}"; do
        while IFS=: read -r file line content; do
            if [[ -n "$file" && -n "$line" ]]; then
                add_finding "info" "Security-related TODO/FIXME" "Security-related comment: ${content:0:50}..." "$file" "$line" "Address security-related TODO/FIXME comments"
            fi
        done < <(find "$PROJECT_ROOT" -type f \( -name "*.js" -o -name "*.ts" -o -name "*.jsx" -o -name "*.tsx" \) ! -path "*/node_modules/*" ! -path "*/.git/*" -exec grep -Hn -i -E "$pattern" {} \; 2>/dev/null || true)
    done
}

# Function to check configuration security
check_configuration_security() {
    if [[ "$CHECK_CONFIG" != "true" ]]; then
        return $EXIT_SUCCESS
    fi
    
    log "INFO" "Checking configuration security..."
    
    # Check .env files
    log "DEBUG" "Checking .env files..."
    
    while IFS= read -r -d '' env_file; do
        if [[ -r "$env_file" ]]; then
            # Check if .env file is in git
            if [[ -d "$PROJECT_ROOT/.git" ]] && command_exists "git"; then
                if git -C "$PROJECT_ROOT" ls-files --error-unmatch "$env_file" >/dev/null 2>&1; then
                    add_finding "critical" "Environment file in version control" ".env file is tracked by git: $env_file" "$env_file" "" "Add .env files to .gitignore and remove from git history"
                fi
            fi
            
            # Check for weak secrets in .env
            while IFS=: read -r line_num line_content; do
                if [[ "$line_content" =~ ^[A-Z_]+=(password|123456|admin|test|secret)$ ]]; then
                    add_finding "high" "Weak secret in environment file" "Weak or default secret: ${line_content:0:30}..." "$env_file" "$line_num" "Use strong, randomly generated secrets"
                fi
            done < <(grep -n "=" "$env_file" 2>/dev/null || true)
        fi
    done < <(find "$PROJECT_ROOT" -name ".env*" -type f -print0 2>/dev/null)
    
    # Check package.json for security configurations
    if [[ -f "$PROJECT_ROOT/package.json" ]]; then
        log "DEBUG" "Checking package.json security configurations..."
        
        if command_exists "jq"; then
            # Check for scripts that might be dangerous
            local dangerous_scripts=$(jq -r '.scripts // {} | to_entries[] | select(.value | test("rm -rf|sudo|curl.*sh|wget.*sh")) | .key' "$PROJECT_ROOT/package.json" 2>/dev/null || true)
            
            if [[ -n "$dangerous_scripts" ]]; then
                add_finding "medium" "Potentially dangerous npm scripts" "Scripts with dangerous commands: $dangerous_scripts" "package.json" "" "Review and secure npm scripts"
            fi
            
            # Check for missing security-related fields
            local homepage=$(jq -r '.homepage // empty' "$PROJECT_ROOT/package.json" 2>/dev/null)
            local repository=$(jq -r '.repository // empty' "$PROJECT_ROOT/package.json" 2>/dev/null)
            
            if [[ -z "$homepage" ]]; then
                add_finding "info" "Missing homepage in package.json" "Homepage field is missing" "package.json" "" "Add homepage field for transparency"
            fi
            
            if [[ -z "$repository" ]]; then
                add_finding "info" "Missing repository in package.json" "Repository field is missing" "package.json" "" "Add repository field for transparency"
            fi
        fi
    fi
    
    # Check for default passwords in config files
    log "DEBUG" "Checking for default passwords in config files..."
    
    local config_files=("config.json" "config.js" "config.ts" "settings.json" "app.config.js")
    
    for config_file in "${config_files[@]}"; do
        if [[ -f "$PROJECT_ROOT/$config_file" ]]; then
            while IFS=: read -r line_num line_content; do
                if [[ "$line_content" =~ (password|secret|key).*[:=].*(admin|password|123456|secret|test) ]]; then
                    add_finding "high" "Default password in config" "Default or weak password: ${line_content:0:30}..." "$config_file" "$line_num" "Change default passwords"
                fi
            done < <(grep -n -i -E "(password|secret|key)" "$PROJECT_ROOT/$config_file" 2>/dev/null || true)
        fi
    done
    
    # Check SSL/TLS configuration
    log "DEBUG" "Checking SSL/TLS configuration..."
    
    while IFS=: read -r file line content; do
        if [[ -n "$file" && -n "$line" ]]; then
            if [[ "$content" =~ (ssl.*false|tls.*false|rejectUnauthorized.*false) ]]; then
                add_finding "high" "Insecure SSL/TLS configuration" "SSL/TLS security disabled: ${content:0:50}..." "$file" "$line" "Enable SSL/TLS security checks"
            fi
        fi
    done < <(find "$PROJECT_ROOT" -type f \( -name "*.js" -o -name "*.ts" -o -name "*.json" \) ! -path "*/node_modules/*" ! -path "*/.git/*" -exec grep -Hn -i -E "(ssl|tls|rejectUnauthorized)" {} \; 2>/dev/null || true)
}

# Function to check Docker security
check_docker_security() {
    if [[ "$CHECK_DOCKER" != "true" ]] || ! command_exists "docker"; then
        return $EXIT_SUCCESS
    fi
    
    log "INFO" "Checking Docker security..."
    
    # Check Dockerfile
    if [[ -f "$PROJECT_ROOT/Dockerfile" ]]; then
        log "DEBUG" "Checking Dockerfile security..."
        
        # Check for running as root
        if ! grep -q "USER " "$PROJECT_ROOT/Dockerfile"; then
            add_finding "medium" "Docker container runs as root" "No USER instruction found in Dockerfile" "Dockerfile" "" "Add USER instruction to run as non-root user"
        fi
        
        # Check for COPY --chown
        if grep -q "COPY " "$PROJECT_ROOT/Dockerfile" && ! grep -q "COPY --chown" "$PROJECT_ROOT/Dockerfile"; then
            add_finding "low" "Docker COPY without ownership" "COPY instruction without --chown" "Dockerfile" "" "Use COPY --chown to set proper ownership"
        fi
        
        # Check for ADD instead of COPY
        if grep -q "ADD " "$PROJECT_ROOT/Dockerfile"; then
            add_finding "low" "Docker ADD instruction used" "ADD instruction can be dangerous" "Dockerfile" "" "Use COPY instead of ADD when possible"
        fi
        
        # Check for latest tag
        while IFS=: read -r line_num line_content; do
            if [[ "$line_content" =~ FROM.*:latest ]]; then
                add_finding "medium" "Docker image uses latest tag" "Using latest tag: ${line_content:0:50}..." "Dockerfile" "$line_num" "Use specific version tags instead of latest"
            fi
        done < <(grep -n "FROM " "$PROJECT_ROOT/Dockerfile" 2>/dev/null || true)
        
        # Check for secrets in Dockerfile
        while IFS=: read -r line_num line_content; do
            if [[ "$line_content" =~ (password|secret|key|token).*= ]]; then
                add_finding "critical" "Secret in Dockerfile" "Potential secret: