#!/bin/bash

# PomoMate-ByteRTC Build Script
# This script builds the application for production deployment

set -euo pipefail

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Configuration
PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BUILD_DIR="${PROJECT_ROOT}/dist"
BACKEND_BUILD_DIR="${PROJECT_ROOT}/backend/dist"
LOG_FILE="${PROJECT_ROOT}/build.log"
TIMESTAMP=$(date '+%Y-%m-%d %H:%M:%S')

# Default values
ENVIRONMENT="production"
CLEAN_BUILD=false
SKIP_TESTS=false
SKIP_LINT=false
VERBOSE=false
DOCKER_BUILD=false
DOCKER_TAG="latest"
DOCKER_REGISTRY=""
PARALLEL_BUILD=true

# Functions
log() {
    echo -e "${GREEN}[$(date '+%Y-%m-%d %H:%M:%S')] $1${NC}" | tee -a "$LOG_FILE"
}

warn() {
    echo -e "${YELLOW}[$(date '+%Y-%m-%d %H:%M:%S')] WARNING: $1${NC}" | tee -a "$LOG_FILE"
}

error() {
    echo -e "${RED}[$(date '+%Y-%m-%d %H:%M:%S')] ERROR: $1${NC}" | tee -a "$LOG_FILE"
}

info() {
    echo -e "${BLUE}[$(date '+%Y-%m-%d %H:%M:%S')] INFO: $1${NC}" | tee -a "$LOG_FILE"
}

show_help() {
    cat << EOF
PomoMate-ByteRTC Build Script

Usage: $0 [OPTIONS]

OPTIONS:
    -e, --environment ENV    Build environment (development|staging|production) [default: production]
    -c, --clean             Clean build directories before building
    -t, --skip-tests        Skip running tests
    -l, --skip-lint         Skip linting
    -v, --verbose           Enable verbose output
    -d, --docker            Build Docker image
    -T, --docker-tag TAG    Docker image tag [default: latest]
    -r, --registry URL      Docker registry URL
    -s, --sequential        Build sequentially (disable parallel build)
    -h, --help              Show this help message

EXAMPLES:
    $0                                          # Build for production
    $0 -e development -c                        # Clean build for development
    $0 -d -T v1.0.0 -r ghcr.io/pomomate       # Build Docker image with tag
    $0 --skip-tests --skip-lint                 # Quick build without tests/lint
    $0 -v                                       # Verbose build

ENVIRONMENT VARIABLES:
    NODE_ENV                Build environment
    BUILD_PARALLEL          Enable/disable parallel build (true/false)
    DOCKER_BUILDKIT         Enable Docker BuildKit (1/0)
    BUILD_CACHE_DIR         Custom build cache directory

EOF
}

check_dependencies() {
    log "Checking build dependencies..."
    
    # Check Node.js
    if ! command -v node &> /dev/null; then
        error "Node.js is not installed"
        exit 1
    fi
    
    local node_version=$(node --version | sed 's/v//')
    local required_version="18.0.0"
    
    if ! npx semver -r ">=$required_version" "$node_version" &> /dev/null; then
        error "Node.js version $node_version is not supported. Required: >=$required_version"
        exit 1
    fi
    
    info "Node.js version: $node_version ✓"
    
    # Check npm
    if ! command -v npm &> /dev/null; then
        error "npm is not installed"
        exit 1
    fi
    
    info "npm version: $(npm --version) ✓"
    
    # Check Docker if needed
    if [ "$DOCKER_BUILD" = true ]; then
        if ! command -v docker &> /dev/null; then
            error "Docker is not installed"
            exit 1
        fi
        info "Docker version: $(docker --version) ✓"
    fi
    
    # Check TypeScript
    if ! npx tsc --version &> /dev/null; then
        warn "TypeScript not found globally, using local version"
    fi
    
    log "All dependencies check passed ✓"
}

clean_build_dirs() {
    if [ "$CLEAN_BUILD" = true ]; then
        log "Cleaning build directories..."
        
        # Remove build directories
        rm -rf "$BUILD_DIR"
        rm -rf "$BACKEND_BUILD_DIR"
        rm -rf "${PROJECT_ROOT}/node_modules/.cache"
        rm -rf "${PROJECT_ROOT}/backend/node_modules/.cache"
        
        # Remove TypeScript build info
        find "$PROJECT_ROOT" -name "*.tsbuildinfo" -delete
        
        log "Build directories cleaned ✓"
    fi
}

install_dependencies() {
    log "Installing dependencies..."
    
    cd "$PROJECT_ROOT"
    
    # Install root dependencies
    if [ "$VERBOSE" = true ]; then
        npm ci --production=false
    else
        npm ci --production=false --silent
    fi
    
    # Install backend dependencies
    cd "${PROJECT_ROOT}/backend"
    if [ "$VERBOSE" = true ]; then
        npm ci --production=false
    else
        npm ci --production=false --silent
    fi
    
    cd "$PROJECT_ROOT"
    log "Dependencies installed ✓"
}

run_linting() {
    if [ "$SKIP_LINT" = false ]; then
        log "Running linting..."
        
        cd "$PROJECT_ROOT"
        
        # Lint root project
        if npm run lint &> /dev/null; then
            info "Root project linting passed ✓"
        else
            warn "Root project linting failed"
        fi
        
        # Lint backend
        cd "${PROJECT_ROOT}/backend"
        if npm run lint &> /dev/null; then
            info "Backend linting passed ✓"
        else
            warn "Backend linting failed"
        fi
        
        cd "$PROJECT_ROOT"
        log "Linting completed"
    else
        warn "Skipping linting"
    fi
}

run_type_checking() {
    log "Running TypeScript type checking..."
    
    cd "$PROJECT_ROOT"
    
    # Type check root project
    if npm run type-check &> /dev/null; then
        info "Root project type checking passed ✓"
    else
        error "Root project type checking failed"
        exit 1
    fi
    
    # Type check backend
    cd "${PROJECT_ROOT}/backend"
    if npm run type-check &> /dev/null; then
        info "Backend type checking passed ✓"
    else
        error "Backend type checking failed"
        exit 1
    fi
    
    cd "$PROJECT_ROOT"
    log "Type checking completed ✓"
}

run_tests() {
    if [ "$SKIP_TESTS" = false ]; then
        log "Running tests..."
        
        cd "$PROJECT_ROOT"
        
        # Run root project tests
        if npm run test:unit &> /dev/null; then
            info "Root project tests passed ✓"
        else
            warn "Root project tests failed"
        fi
        
        # Run backend tests
        cd "${PROJECT_ROOT}/backend"
        if npm run test:unit &> /dev/null; then
            info "Backend tests passed ✓"
        else
            warn "Backend tests failed"
        fi
        
        cd "$PROJECT_ROOT"
        log "Tests completed"
    else
        warn "Skipping tests"
    fi
}

build_application() {
    log "Building application for $ENVIRONMENT environment..."
    
    # Set environment variables
    export NODE_ENV="$ENVIRONMENT"
    export BUILD_TIMESTAMP="$TIMESTAMP"
    
    cd "$PROJECT_ROOT"
    
    if [ "$PARALLEL_BUILD" = true ]; then
        log "Building in parallel mode..."
        
        # Build root project in background
        (
            log "Building root project..."
            if npm run build &> /dev/null; then
                info "Root project build completed ✓"
            else
                error "Root project build failed"
                exit 1
            fi
        ) &
        
        # Build backend in background
        (
            cd "${PROJECT_ROOT}/backend"
            log "Building backend..."
            if npm run build &> /dev/null; then
                info "Backend build completed ✓"
            else
                error "Backend build failed"
                exit 1
            fi
        ) &
        
        # Wait for all background jobs
        wait
        
    else
        log "Building in sequential mode..."
        
        # Build root project
        log "Building root project..."
        if npm run build; then
            info "Root project build completed ✓"
        else
            error "Root project build failed"
            exit 1
        fi
        
        # Build backend
        cd "${PROJECT_ROOT}/backend"
        log "Building backend..."
        if npm run build; then
            info "Backend build completed ✓"
        else
            error "Backend build failed"
            exit 1
        fi
    fi
    
    cd "$PROJECT_ROOT"
    log "Application build completed ✓"
}

optimize_build() {
    log "Optimizing build..."
    
    # Remove source maps in production
    if [ "$ENVIRONMENT" = "production" ]; then
        find "$BUILD_DIR" -name "*.map" -delete 2>/dev/null || true
        find "$BACKEND_BUILD_DIR" -name "*.map" -delete 2>/dev/null || true
        info "Source maps removed for production ✓"
    fi
    
    # Compress build artifacts
    if command -v gzip &> /dev/null; then
        find "$BUILD_DIR" -name "*.js" -exec gzip -k {} \; 2>/dev/null || true
        find "$BUILD_DIR" -name "*.css" -exec gzip -k {} \; 2>/dev/null || true
        info "Build artifacts compressed ✓"
    fi
    
    log "Build optimization completed ✓"
}

build_docker_image() {
    if [ "$DOCKER_BUILD" = true ]; then
        log "Building Docker image..."
        
        cd "$PROJECT_ROOT"
        
        # Set Docker BuildKit
        export DOCKER_BUILDKIT=1
        
        # Build image
        local image_name="pomomate-bytertc"
        if [ -n "$DOCKER_REGISTRY" ]; then
            image_name="${DOCKER_REGISTRY}/${image_name}"
        fi
        
        local full_tag="${image_name}:${DOCKER_TAG}"
        
        if docker build \
            --build-arg NODE_ENV="$ENVIRONMENT" \
            --build-arg BUILD_TIMESTAMP="$TIMESTAMP" \
            --tag "$full_tag" \
            --tag "${image_name}:latest" \
            .; then
            info "Docker image built successfully: $full_tag ✓"
        else
            error "Docker image build failed"
            exit 1
        fi
        
        # Push to registry if specified
        if [ -n "$DOCKER_REGISTRY" ]; then
            log "Pushing Docker image to registry..."
            if docker push "$full_tag" && docker push "${image_name}:latest"; then
                info "Docker image pushed successfully ✓"
            else
                error "Docker image push failed"
                exit 1
            fi
        fi
        
        log "Docker build completed ✓"
    fi
}

generate_build_info() {
    log "Generating build information..."
    
    local build_info_file="${BUILD_DIR}/build-info.json"
    local backend_build_info_file="${BACKEND_BUILD_DIR}/build-info.json"
    
    # Create build info
    cat > "$build_info_file" << EOF
{
  "timestamp": "$TIMESTAMP",
  "environment": "$ENVIRONMENT",
  "version": "$(npm pkg get version | tr -d '"')",
  "commit": "$(git rev-parse HEAD 2>/dev/null || echo 'unknown')",
  "branch": "$(git rev-parse --abbrev-ref HEAD 2>/dev/null || echo 'unknown')",
  "nodeVersion": "$(node --version)",
  "npmVersion": "$(npm --version)",
  "buildDuration": "$(date '+%Y-%m-%d %H:%M:%S')"
}
EOF
    
    # Copy to backend build
    cp "$build_info_file" "$backend_build_info_file"
    
    info "Build information generated ✓"
}

show_build_summary() {
    log "Build Summary"
    echo "=================================="
    echo "Environment: $ENVIRONMENT"
    echo "Timestamp: $TIMESTAMP"
    echo "Build Directory: $BUILD_DIR"
    echo "Backend Build Directory: $BACKEND_BUILD_DIR"
    
    if [ -d "$BUILD_DIR" ]; then
        echo "Build Size: $(du -sh "$BUILD_DIR" | cut -f1)"
    fi
    
    if [ -d "$BACKEND_BUILD_DIR" ]; then
        echo "Backend Build Size: $(du -sh "$BACKEND_BUILD_DIR" | cut -f1)"
    fi
    
    if [ "$DOCKER_BUILD" = true ]; then
        echo "Docker Image: Built ✓"
    fi
    
    echo "Log File: $LOG_FILE"
    echo "=================================="
}

cleanup() {
    # Cleanup function for script exit
    if [ $? -ne 0 ]; then
        error "Build failed! Check $LOG_FILE for details"
    fi
}

# Parse command line arguments
while [[ $# -gt 0 ]]; do
    case $1 in
        -e|--environment)
            ENVIRONMENT="$2"
            shift 2
            ;;
        -c|--clean)
            CLEAN_BUILD=true
            shift
            ;;
        -t|--skip-tests)
            SKIP_TESTS=true
            shift
            ;;
        -l|--skip-lint)
            SKIP_LINT=true
            shift
            ;;
        -v|--verbose)
            VERBOSE=true
            shift
            ;;
        -d|--docker)
            DOCKER_BUILD=true
            shift
            ;;
        -T|--docker-tag)
            DOCKER_TAG="$2"
            shift 2
            ;;
        -r|--registry)
            DOCKER_REGISTRY="$2"
            shift 2
            ;;
        -s|--sequential)
            PARALLEL_BUILD=false
            shift
            ;;
        -h|--help)
            show_help
            exit 0
            ;;
        *)
            error "Unknown option: $1"
            show_help
            exit 1
            ;;
    esac
done

# Validate environment
if [[ ! "$ENVIRONMENT" =~ ^(development|staging|production)$ ]]; then
    error "Invalid environment: $ENVIRONMENT. Must be development, staging, or production"
    exit 1
fi

# Set trap for cleanup
trap cleanup EXIT

# Main build process
main() {
    log "Starting PomoMate-ByteRTC build process..."
    log "Environment: $ENVIRONMENT"
    log "Build started at: $TIMESTAMP"
    
    # Initialize log file
    echo "Build Log - $TIMESTAMP" > "$LOG_FILE"
    
    # Build steps
    check_dependencies
    clean_build_dirs
    install_dependencies
    run_linting
    run_type_checking
    run_tests
    build_application
    optimize_build
    generate_build_info
    build_docker_image
    
    log "Build completed successfully! ✓"
    show_build_summary
}

# Run main function
main "$