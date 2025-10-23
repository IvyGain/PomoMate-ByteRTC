#!/bin/bash

# PomoMate-ByteRTC Health Check Script
# This script performs comprehensive health checks for the application

set -euo pipefail

# Configuration
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(dirname "$SCRIPT_DIR")"
LOG_FILE="${PROJECT_ROOT}/logs/health-check.log"
CONFIG_FILE="${PROJECT_ROOT}/.env"

# Default values
DEFAULT_HOST="localhost"
DEFAULT_PORT="3000"
DEFAULT_TIMEOUT="30"
DEFAULT_RETRIES="3"
DEFAULT_INTERVAL="5"

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Health check configuration
HEALTH_HOST="${HEALTH_HOST:-$DEFAULT_HOST}"
HEALTH_PORT="${HEALTH_PORT:-$DEFAULT_PORT}"
HEALTH_TIMEOUT="${HEALTH_TIMEOUT:-$DEFAULT_TIMEOUT}"
HEALTH_RETRIES="${HEALTH_RETRIES:-$DEFAULT_RETRIES}"
HEALTH_INTERVAL="${HEALTH_INTERVAL:-$DEFAULT_INTERVAL}"
HEALTH_PROTOCOL="${HEALTH_PROTOCOL:-http}"

# Health check endpoints
HEALTH_ENDPOINT="/api/health"
DETAILED_HEALTH_ENDPOINT="/api/health/detailed"
LIVENESS_ENDPOINT="/api/health/live"
READINESS_ENDPOINT="/api/health/ready"
STARTUP_ENDPOINT="/api/health/startup"
METRICS_ENDPOINT="/api/health/metrics"

# Flags
VERBOSE=false
QUIET=false
DETAILED=false
CONTINUOUS=false
SAVE_LOGS=false
CHECK_DEPENDENCIES=false
CHECK_EXTERNAL=false
ALERT_ON_FAILURE=false
PROMETHEUS_FORMAT=false

# Exit codes
EXIT_SUCCESS=0
EXIT_HEALTH_FAILED=1
EXIT_DEPENDENCY_FAILED=2
EXIT_EXTERNAL_FAILED=3
EXIT_CONFIG_ERROR=4
EXIT_NETWORK_ERROR=5

# Function to print usage
usage() {
    cat << EOF
Usage: $0 [OPTIONS]

PomoMate-ByteRTC Health Check Script

OPTIONS:
    -h, --help              Show this help message
    -v, --verbose           Enable verbose output
    -q, --quiet             Suppress output (except errors)
    -d, --detailed          Perform detailed health checks
    -c, --continuous        Run health checks continuously
    -l, --log               Save logs to file
    -D, --dependencies      Check system dependencies
    -e, --external          Check external services
    -a, --alert             Send alerts on failure
    -p, --prometheus        Output in Prometheus format
    
    --host HOST             Health check host (default: $DEFAULT_HOST)
    --port PORT             Health check port (default: $DEFAULT_PORT)
    --timeout SECONDS       Request timeout (default: $DEFAULT_TIMEOUT)
    --retries COUNT         Number of retries (default: $DEFAULT_RETRIES)
    --interval SECONDS      Interval between checks in continuous mode (default: $DEFAULT_INTERVAL)
    --protocol PROTOCOL     Protocol to use (http/https, default: http)

EXAMPLES:
    $0                      Basic health check
    $0 -d                   Detailed health check
    $0 -c --interval 10     Continuous health check every 10 seconds
    $0 -D -e               Check dependencies and external services
    $0 --host api.example.com --port 443 --protocol https
    $0 -p                   Output in Prometheus format

EXIT CODES:
    0   Success
    1   Health check failed
    2   Dependency check failed
    3   External service check failed
    4   Configuration error
    5   Network error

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
            "DEBUG")
                if [[ "$VERBOSE" == "true" ]]; then
                    echo -e "[DEBUG] $message"
                fi
                ;;
        esac
    fi
}

# Function to check if a command exists
command_exists() {
    command -v "$1" >/dev/null 2>&1
}

# Function to load configuration
load_config() {
    if [[ -f "$CONFIG_FILE" ]]; then
        log "DEBUG" "Loading configuration from $CONFIG_FILE"
        # Source the .env file safely
        set -a
        source "$CONFIG_FILE"
        set +a
        
        # Override with environment-specific values
        HEALTH_HOST="${HEALTH_HOST:-${HOST:-$DEFAULT_HOST}}"
        HEALTH_PORT="${HEALTH_PORT:-${PORT:-$DEFAULT_PORT}}"
    else
        log "WARN" "Configuration file not found: $CONFIG_FILE"
    fi
}

# Function to check system dependencies
check_dependencies() {
    log "INFO" "Checking system dependencies..."
    
    local failed=false
    
    # Check required commands
    local required_commands=("curl" "jq" "node" "npm")
    
    for cmd in "${required_commands[@]}"; do
        if command_exists "$cmd"; then
            log "SUCCESS" "✓ $cmd is available"
            if [[ "$VERBOSE" == "true" ]]; then
                local version=$($cmd --version 2>/dev/null | head -n1 || echo "Unknown version")
                log "DEBUG" "  Version: $version"
            fi
        else
            log "ERROR" "✗ $cmd is not available"
            failed=true
        fi
    done
    
    # Check Node.js version
    if command_exists "node"; then
        local node_version=$(node --version | sed 's/v//')
        local required_version="16.0.0"
        
        if [[ "$(printf '%s\n' "$required_version" "$node_version" | sort -V | head -n1)" == "$required_version" ]]; then
            log "SUCCESS" "✓ Node.js version $node_version meets requirements"
        else
            log "ERROR" "✗ Node.js version $node_version is below required $required_version"
            failed=true
        fi
    fi
    
    # Check npm packages
    if [[ -f "$PROJECT_ROOT/package.json" ]] && command_exists "npm"; then
        log "INFO" "Checking npm dependencies..."
        
        if npm list --depth=0 >/dev/null 2>&1; then
            log "SUCCESS" "✓ npm dependencies are satisfied"
        else
            log "WARN" "⚠ Some npm dependencies may be missing"
            if [[ "$VERBOSE" == "true" ]]; then
                npm list --depth=0 2>&1 | grep -E "(UNMET|missing)" || true
            fi
        fi
    fi
    
    # Check disk space
    local disk_usage=$(df "$PROJECT_ROOT" | awk 'NR==2 {print $5}' | sed 's/%//')
    if [[ "$disk_usage" -lt 90 ]]; then
        log "SUCCESS" "✓ Disk usage: ${disk_usage}%"
    else
        log "WARN" "⚠ High disk usage: ${disk_usage}%"
    fi
    
    # Check memory
    if command_exists "free"; then
        local memory_usage=$(free | awk 'NR==2{printf "%.0f", $3*100/$2}')
        if [[ "$memory_usage" -lt 90 ]]; then
            log "SUCCESS" "✓ Memory usage: ${memory_usage}%"
        else
            log "WARN" "⚠ High memory usage: ${memory_usage}%"
        fi
    fi
    
    if [[ "$failed" == "true" ]]; then
        log "ERROR" "Dependency check failed"
        return $EXIT_DEPENDENCY_FAILED
    fi
    
    log "SUCCESS" "All dependencies check passed"
    return $EXIT_SUCCESS
}

# Function to make HTTP request with retries
make_request() {
    local url="$1"
    local expected_status="${2:-200}"
    local retries="$HEALTH_RETRIES"
    local timeout="$HEALTH_TIMEOUT"
    
    log "DEBUG" "Making request to: $url"
    
    for ((i=1; i<=retries; i++)); do
        log "DEBUG" "Attempt $i/$retries"
        
        local response
        local status_code
        local response_time
        
        # Measure response time
        local start_time=$(date +%s.%N)
        
        if response=$(curl -s -w "%{http_code}" --max-time "$timeout" "$url" 2>/dev/null); then
            local end_time=$(date +%s.%N)
            response_time=$(echo "$end_time - $start_time" | bc -l 2>/dev/null || echo "0")
            
            status_code="${response: -3}"
            response="${response%???}"
            
            log "DEBUG" "Status code: $status_code, Response time: ${response_time}s"
            
            if [[ "$status_code" == "$expected_status" ]]; then
                log "DEBUG" "Request successful"
                echo "$response"
                return $EXIT_SUCCESS
            else
                log "WARN" "Unexpected status code: $status_code (expected: $expected_status)"
            fi
        else
            log "WARN" "Request failed (attempt $i/$retries)"
        fi
        
        if [[ "$i" -lt "$retries" ]]; then
            log "DEBUG" "Waiting before retry..."
            sleep 2
        fi
    done
    
    log "ERROR" "Request failed after $retries attempts"
    return $EXIT_NETWORK_ERROR
}

# Function to check basic health
check_basic_health() {
    local url="${HEALTH_PROTOCOL}://${HEALTH_HOST}:${HEALTH_PORT}${HEALTH_ENDPOINT}"
    
    log "INFO" "Checking basic health: $url"
    
    local response
    if response=$(make_request "$url" "200"); then
        if command_exists "jq" && echo "$response" | jq . >/dev/null 2>&1; then
            local status=$(echo "$response" | jq -r '.status // "unknown"')
            local uptime=$(echo "$response" | jq -r '.uptime // 0')
            
            case "$status" in
                "healthy")
                    log "SUCCESS" "✓ Application is healthy (uptime: ${uptime}s)"
                    return $EXIT_SUCCESS
                    ;;
                "degraded")
                    log "WARN" "⚠ Application is degraded (uptime: ${uptime}s)"
                    return $EXIT_SUCCESS
                    ;;
                "unhealthy")
                    log "ERROR" "✗ Application is unhealthy (uptime: ${uptime}s)"
                    return $EXIT_HEALTH_FAILED
                    ;;
                *)
                    log "WARN" "⚠ Unknown health status: $status"
                    return $EXIT_HEALTH_FAILED
                    ;;
            esac
        else
            log "SUCCESS" "✓ Health endpoint responded"
            return $EXIT_SUCCESS
        fi
    else
        log "ERROR" "✗ Health check failed"
        return $EXIT_HEALTH_FAILED
    fi
}

# Function to check detailed health
check_detailed_health() {
    local url="${HEALTH_PROTOCOL}://${HEALTH_HOST}:${HEALTH_PORT}${DETAILED_HEALTH_ENDPOINT}"
    
    log "INFO" "Checking detailed health: $url"
    
    local response
    if response=$(make_request "$url" "200"); then
        if command_exists "jq" && echo "$response" | jq . >/dev/null 2>&1; then
            local status=$(echo "$response" | jq -r '.status // "unknown"')
            local uptime=$(echo "$response" | jq -r '.uptime // 0')
            
            log "INFO" "Overall status: $status (uptime: ${uptime}s)"
            
            # Check individual components
            local checks=$(echo "$response" | jq -r '.checks // {}' 2>/dev/null)
            if [[ "$checks" != "{}" ]]; then
                log "INFO" "Component status:"
                
                echo "$response" | jq -r '.checks | to_entries[] | "\(.key): \(.value.status) - \(.value.message // "No message")"' 2>/dev/null | while read -r line; do
                    local component=$(echo "$line" | cut -d: -f1)
                    local comp_status=$(echo "$line" | cut -d: -f2 | cut -d' ' -f2)
                    local message=$(echo "$line" | cut -d'-' -f2- | sed 's/^ *//')
                    
                    case "$comp_status" in
                        "pass")
                            log "SUCCESS" "  ✓ $component: $message"
                            ;;
                        "warn")
                            log "WARN" "  ⚠ $component: $message"
                            ;;
                        "fail")
                            log "ERROR" "  ✗ $component: $message"
                            ;;
                        *)
                            log "INFO" "  ? $component: $message"
                            ;;
                    esac
                done
            fi
            
            # Check system metrics
            if [[ "$VERBOSE" == "true" ]]; then
                local memory_pct=$(echo "$response" | jq -r '.system.memory.percentage // 0' 2>/dev/null)
                local cpu_usage=$(echo "$response" | jq -r '.system.cpu.usage // 0' 2>/dev/null)
                
                log "INFO" "System metrics:"
                log "INFO" "  Memory usage: ${memory_pct}%"
                log "INFO" "  CPU usage: ${cpu_usage}%"
            fi
            
            case "$status" in
                "healthy")
                    return $EXIT_SUCCESS
                    ;;
                "degraded")
                    return $EXIT_SUCCESS
                    ;;
                "unhealthy")
                    return $EXIT_HEALTH_FAILED
                    ;;
                *)
                    return $EXIT_HEALTH_FAILED
                    ;;
            esac
        else
            log "SUCCESS" "✓ Detailed health endpoint responded"
            return $EXIT_SUCCESS
        fi
    else
        log "ERROR" "✗ Detailed health check failed"
        return $EXIT_HEALTH_FAILED
    fi
}

# Function to check Kubernetes probes
check_k8s_probes() {
    log "INFO" "Checking Kubernetes probes..."
    
    local failed=false
    
    # Liveness probe
    local liveness_url="${HEALTH_PROTOCOL}://${HEALTH_HOST}:${HEALTH_PORT}${LIVENESS_ENDPOINT}"
    if make_request "$liveness_url" "200" >/dev/null; then
        log "SUCCESS" "✓ Liveness probe passed"
    else
        log "ERROR" "✗ Liveness probe failed"
        failed=true
    fi
    
    # Readiness probe
    local readiness_url="${HEALTH_PROTOCOL}://${HEALTH_HOST}:${HEALTH_PORT}${READINESS_ENDPOINT}"
    if make_request "$readiness_url" "200" >/dev/null; then
        log "SUCCESS" "✓ Readiness probe passed"
    else
        log "ERROR" "✗ Readiness probe failed"
        failed=true
    fi
    
    # Startup probe
    local startup_url="${HEALTH_PROTOCOL}://${HEALTH_HOST}:${HEALTH_PORT}${STARTUP_ENDPOINT}"
    if make_request "$startup_url" "200" >/dev/null; then
        log "SUCCESS" "✓ Startup probe passed"
    else
        log "ERROR" "✗ Startup probe failed"
        failed=true
    fi
    
    if [[ "$failed" == "true" ]]; then
        return $EXIT_HEALTH_FAILED
    fi
    
    return $EXIT_SUCCESS
}

# Function to check external services
check_external_services() {
    log "INFO" "Checking external services..."
    
    local failed=false
    
    # Check database connectivity (if configured)
    if [[ -n "${DATABASE_URL:-}" ]]; then
        log "INFO" "Checking database connectivity..."
        
        # Extract host and port from DATABASE_URL
        local db_host=$(echo "$DATABASE_URL" | sed -n 's/.*@\([^:]*\):.*/\1/p')
        local db_port=$(echo "$DATABASE_URL" | sed -n 's/.*:\([0-9]*\)\/.*/\1/p')
        
        if [[ -n "$db_host" && -n "$db_port" ]]; then
            if command_exists "nc" || command_exists "netcat"; then
                local nc_cmd="nc"
                command_exists "nc" || nc_cmd="netcat"
                
                if timeout 5 $nc_cmd -z "$db_host" "$db_port" 2>/dev/null; then
                    log "SUCCESS" "✓ Database is reachable ($db_host:$db_port)"
                else
                    log "ERROR" "✗ Database is not reachable ($db_host:$db_port)"
                    failed=true
                fi
            else
                log "WARN" "⚠ Cannot check database connectivity (nc/netcat not available)"
            fi
        else
            log "WARN" "⚠ Cannot parse database URL"
        fi
    fi
    
    # Check Redis connectivity (if configured)
    if [[ -n "${REDIS_URL:-}" ]]; then
        log "INFO" "Checking Redis connectivity..."
        
        # Extract host and port from REDIS_URL
        local redis_host=$(echo "$REDIS_URL" | sed -n 's/.*:\/\/\([^:]*\):.*/\1/p')
        local redis_port=$(echo "$REDIS_URL" | sed -n 's/.*:\([0-9]*\)$/\1/p')
        
        if [[ -n "$redis_host" && -n "$redis_port" ]]; then
            if command_exists "nc" || command_exists "netcat"; then
                local nc_cmd="nc"
                command_exists "nc" || nc_cmd="netcat"
                
                if timeout 5 $nc_cmd -z "$redis_host" "$redis_port" 2>/dev/null; then
                    log "SUCCESS" "✓ Redis is reachable ($redis_host:$redis_port)"
                else
                    log "ERROR" "✗ Redis is not reachable ($redis_host:$redis_port)"
                    failed=true
                fi
            else
                log "WARN" "⚠ Cannot check Redis connectivity (nc/netcat not available)"
            fi
        else
            log "WARN" "⚠ Cannot parse Redis URL"
        fi
    fi
    
    # Check internet connectivity
    if command_exists "ping"; then
        if ping -c 1 -W 5 8.8.8.8 >/dev/null 2>&1; then
            log "SUCCESS" "✓ Internet connectivity available"
        else
            log "WARN" "⚠ Internet connectivity issues"
        fi
    fi
    
    if [[ "$failed" == "true" ]]; then
        return $EXIT_EXTERNAL_FAILED
    fi
    
    return $EXIT_SUCCESS
}

# Function to get Prometheus metrics
get_prometheus_metrics() {
    local url="${HEALTH_PROTOCOL}://${HEALTH_HOST}:${HEALTH_PORT}${METRICS_ENDPOINT}"
    
    log "DEBUG" "Getting Prometheus metrics: $url"
    
    local response
    if response=$(make_request "$url" "200"); then
        echo "$response"
        return $EXIT_SUCCESS
    else
        log "ERROR" "Failed to get Prometheus metrics"
        return $EXIT_NETWORK_ERROR
    fi
}

# Function to send alert
send_alert() {
    local message="$1"
    local severity="${2:-warning}"
    
    log "INFO" "Sending alert: $message"
    
    # Here you would integrate with your alerting system
    # Examples: Slack, Discord, email, PagerDuty, etc.
    
    # Example webhook alert (uncomment and configure as needed)
    # if [[ -n "${ALERT_WEBHOOK_URL:-}" ]]; then
    #     curl -X POST "$ALERT_WEBHOOK_URL" \
    #          -H "Content-Type: application/json" \
    #          -d "{\"text\":\"[$severity] PomoMate-ByteRTC: $message\"}" \
    #          >/dev/null 2>&1 || log "WARN" "Failed to send webhook alert"
    # fi
    
    # Example email alert (uncomment and configure as needed)
    # if command_exists "mail" && [[ -n "${ALERT_EMAIL:-}" ]]; then
    #     echo "$message" | mail -s "[$severity] PomoMate-ByteRTC Health Alert" "$ALERT_EMAIL" \
    #          >/dev/null 2>&1 || log "WARN" "Failed to send email alert"
    # fi
    
    log "DEBUG" "Alert sent (or would be sent if configured)"
}

# Function to run single health check
run_health_check() {
    local exit_code=$EXIT_SUCCESS
    local start_time=$(date +%s)
    
    log "INFO" "Starting health check..."
    log "INFO" "Target: ${HEALTH_PROTOCOL}://${HEALTH_HOST}:${HEALTH_PORT}"
    
    # Check dependencies if requested
    if [[ "$CHECK_DEPENDENCIES" == "true" ]]; then
        if ! check_dependencies; then
            exit_code=$EXIT_DEPENDENCY_FAILED
        fi
    fi
    
    # Check external services if requested
    if [[ "$CHECK_EXTERNAL" == "true" ]]; then
        if ! check_external_services; then
            exit_code=$EXIT_EXTERNAL_FAILED
        fi
    fi
    
    # Perform health checks
    if [[ "$DETAILED" == "true" ]]; then
        if ! check_detailed_health; then
            exit_code=$EXIT_HEALTH_FAILED
        fi
        
        # Also check K8s probes in detailed mode
        if ! check_k8s_probes; then
            exit_code=$EXIT_HEALTH_FAILED
        fi
    else
        if ! check_basic_health; then
            exit_code=$EXIT_HEALTH_FAILED
        fi
    fi
    
    # Output Prometheus metrics if requested
    if [[ "$PROMETHEUS_FORMAT" == "true" ]]; then
        log "INFO" "Prometheus metrics:"
        get_prometheus_metrics || true
    fi
    
    local end_time=$(date +%s)
    local duration=$((end_time - start_time))
    
    if [[ "$exit_code" == "$EXIT_SUCCESS" ]]; then
        log "SUCCESS" "Health check completed successfully (${duration}s)"
        
        if [[ "$ALERT_ON_FAILURE" == "true" ]]; then
            # Send recovery alert if previous check failed
            # This would require storing previous state
            log "DEBUG" "Health check passed - no alert needed"
        fi
    else
        log "ERROR" "Health check failed (${duration}s)"
        
        if [[ "$ALERT_ON_FAILURE" == "true" ]]; then
            send_alert "Health check failed with exit code $exit_code" "critical"
        fi
    fi
    
    return $exit_code
}

# Function to run continuous health checks
run_continuous_health_check() {
    log "INFO" "Starting continuous health checks (interval: ${HEALTH_INTERVAL}s)"
    log "INFO" "Press Ctrl+C to stop"
    
    local check_count=0
    local failure_count=0
    
    # Trap SIGINT to gracefully exit
    trap 'log "INFO" "Stopping continuous health checks..."; exit 0' INT
    
    while true; do
        check_count=$((check_count + 1))
        
        log "INFO" "Health check #$check_count"
        
        if run_health_check; then
            log "SUCCESS" "Check #$check_count passed"
        else
            failure_count=$((failure_count + 1))
            log "ERROR" "Check #$check_count failed (total failures: $failure_count)"
        fi
        
        log "INFO" "Waiting ${HEALTH_INTERVAL}s until next check..."
        sleep "$HEALTH_INTERVAL"
    done
}

# Main function
main() {
    # Parse command line arguments
    while [[ $# -gt 0 ]]; do
        case $1 in
            -h|--help)
                usage
                exit $EXIT_SUCCESS
                ;;
            -v|--verbose)
                VERBOSE=true
                shift
                ;;
            -q|--quiet)
                QUIET=true
                shift
                ;;
            -d|--detailed)
                DETAILED=true
                shift
                ;;
            -c|--continuous)
                CONTINUOUS=true
                shift
                ;;
            -l|--log)
                SAVE_LOGS=true
                shift
                ;;
            -D|--dependencies)
                CHECK_DEPENDENCIES=true
                shift
                ;;
            -e|--external)
                CHECK_EXTERNAL=true
                shift
                ;;
            -a|--alert)
                ALERT_ON_FAILURE=true
                shift
                ;;
            -p|--prometheus)
                PROMETHEUS_FORMAT=true
                shift
                ;;
            --host)
                HEALTH_HOST="$2"
                shift 2
                ;;
            --port)
                HEALTH_PORT="$2"
                shift 2
                ;;
            --timeout)
                HEALTH_TIMEOUT="$2"
                shift 2
                ;;
            --retries)
                HEALTH_RETRIES="$2"
                shift 2
                ;;
            --interval)
                HEALTH_INTERVAL="$2"
                shift 2
                ;;
            --protocol)
                HEALTH_PROTOCOL="$2"
                shift 2
                ;;
            *)
                log "ERROR" "Unknown option: $1"
                usage
                exit $EXIT_CONFIG_ERROR
                ;;
        esac
    done
    
    # Validate configuration
    if ! [[ "$HEALTH_PORT" =~ ^[0-9]+$ ]] || [[ "$HEALTH_PORT" -lt 1 || "$HEALTH_PORT" -gt 65535 ]]; then
        log "ERROR" "Invalid port: $HEALTH_PORT"
        exit $EXIT_CONFIG_ERROR
    fi
    
    if ! [[ "$HEALTH_TIMEOUT" =~ ^[0-9]+$ ]] || [[ "$HEALTH_TIMEOUT" -lt 1 ]]; then
        log "ERROR" "Invalid timeout: $HEALTH_TIMEOUT"
        exit $EXIT_CONFIG_ERROR
    fi
    
    if ! [[ "$HEALTH_RETRIES" =~ ^[0-9]+$ ]] || [[ "$HEALTH_RETRIES" -lt 1 ]]; then
        log "ERROR" "Invalid retries: $HEALTH_RETRIES"
        exit $EXIT_CONFIG_ERROR
    fi
    
    if [[ "$HEALTH_PROTOCOL" != "http" && "$HEALTH_PROTOCOL" != "https" ]]; then
        log "ERROR" "Invalid protocol: $HEALTH_PROTOCOL (must be http or https)"
        exit $EXIT_CONFIG_ERROR
    fi
    
    # Load configuration
    load_config
    
    # Check required tools
    if ! command_exists "curl"; then
        log "ERROR" "curl is required but not installed"
        exit $EXIT_DEPENDENCY_FAILED
    fi
    
    # Run health checks
    if [[ "$CONTINUOUS" == "true" ]]; then
        run_continuous_health_check
    else
        run_health_check
    fi
}

# Run main function with all arguments
main "$@"